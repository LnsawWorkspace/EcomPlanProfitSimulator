/**
 * ecomplan-sync.js —— 跨标签页同步（无依赖、不引库）
 *
 * 用途：参数页保存成功后广播一条「方案参数已保存」，已打开的报告页据此提示刷新（不自动刷新）。
 * 通道：优先 BroadcastChannel；不支持或异常时退回 localStorage + storage 事件（storage 事件只在其它标签触发，天然不回环）。
 * 消息体：{ type: 'planParamsSaved', workspaceId, groupId, planId, at }
 *
 * 导出：publish(payload) / subscribe(handler)（别名 emitSaved / onSaved）
 * 约定：任何异常都静默降级，不抛错、不影响保存流程。
 */

const CHANNEL_NAME = 'ecomplan-sync';
const STORAGE_KEY = 'ecomplan-sync';
// 兼容两种 type 写法（本文件发出的与历史/文档里的）
const ACCEPTED_TYPES = ['planParamsSaved', 'plan-params-saved'];

let channel = null;
try {
    if (typeof BroadcastChannel === 'function') {
        channel = new BroadcastChannel(CHANNEL_NAME);
    }
} catch (error) {
    channel = null;
}

function normalize(payload) {
    const source = payload || {};
    return {
        type: source.type || 'planParamsSaved',
        workspaceId: source.workspaceId || null,
        groupId: source.groupId || null,
        planId: source.planId || null,
        at: source.at || Date.now(),
    };
}

/**
 * 广播一条消息。返回是否走了任一条通道（失败也返回 false，不抛错）。
 * @param {{type?: string, workspaceId?: string, groupId?: string, planId?: string, at?: number}} payload
 */
export function publish(payload) {
    const message = normalize(payload);
    if (channel) {
        try {
            channel.postMessage(message);
            return true;
        } catch (error) {
            // 通道失效，继续走 localStorage 兜底
        }
    }
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(message));
        localStorage.removeItem(STORAGE_KEY);
        return true;
    } catch (error) {
        return false;
    }
}

/**
 * 订阅消息，返回取消订阅函数。handler 抛错会被吞掉，不影响其它监听者。
 * @param {(message: {type: string, workspaceId: string|null, groupId: string|null, planId: string|null, at: number}) => void} handler
 * @returns {() => void}
 */
export function subscribe(handler) {
    if (typeof handler !== 'function') return function noop() { };
    const deliver = (message) => {
        if (!message || ACCEPTED_TYPES.indexOf(message.type) === -1) return;
        try {
            handler(message);
        } catch (error) {
            // 监听者异常不影响页面其它逻辑
        }
    };
    const onChannelMessage = (event) => deliver(event && event.data);
    const onStorage = (event) => {
        if (!event || event.key !== STORAGE_KEY || !event.newValue) return;
        try {
            deliver(JSON.parse(event.newValue));
        } catch (error) {
            // 坏数据忽略
        }
    };

    if (channel) {
        try {
            channel.addEventListener('message', onChannelMessage);
        } catch (error) {
            // 忽略，storage 兜底仍然可用
        }
    }
    try {
        window.addEventListener('storage', onStorage);
    } catch (error) {
        // 忽略
    }

    return function unsubscribe() {
        try {
            if (channel) channel.removeEventListener('message', onChannelMessage);
        } catch (error) { /* 忽略 */ }
        try {
            window.removeEventListener('storage', onStorage);
        } catch (error) { /* 忽略 */ }
    };
}

// 兼容别的命名（文档/任务里用过 emitSaved / onSaved）
export const emitSaved = publish;
export const onSaved = subscribe;

// 便于控制台排查；不作为对外契约
try {
    window.EcomplanSync = { publish, subscribe, emitSaved, onSaved };
} catch (error) { /* 忽略 */ }
