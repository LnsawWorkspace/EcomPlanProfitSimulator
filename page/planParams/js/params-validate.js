/**
 * 参数页表单校验与错误态（从 PlanParamsManager.js 迁出，逻辑一字未改）。
 * 相对路径基准：本文件在 page/planParams/js/，引仓库根依赖须三层 ../../../。
 */
/**
 * t61 修正（作者定调）：负数是"按字段"拦，不是一刀切。
 * 黑名单 = 不允许负数：售价/单量/数量/商品与赠品成本/采购金额/公允价值/各类退款率与回收率/广告 ROI。
 * 其余（各类支出金额与比例、税率）允许负数——计算器认为用户输入有原因。
 */
const NEGATIVE_FORBIDDEN_IDS = new Set([
    'sale_price', 'sale_Number',
    'goods-num', 'gift-num',
    'goods-purchase_amount', 'goods-purchase_quantity',
    'gift-purchase_amount', 'gift-purchase_quantity',
    'goods-cost_withtax', 'goods-cost_notax', 'goods-fair_value',
    'gift-cost_withtax', 'gift-cost_notax', 'gift-fair_value',
    'advertising_roi',
]);

export function isNegativeForbiddenField(input) {
    const id = input && input.id ? String(input.id) : '';
    if (!id) return false;
    if (NEGATIVE_FORBIDDEN_IDS.has(id)) return true;
    // 退款率 / 回收率：refund_bef_per / refund_ing_rec / xxx-refund_aft_rec 等
    if (/refund_(bef|ing|aft)_(per|rec)$/.test(id)) return true;
    // 支出类（金额/比例）与税率：与 domain 的 min:0 保持一致（domain 侧不改，保持一致）
    if (/^expense(PerOrder|MNPerOrder|Fixed)-(value|order_per|input_rate|output_rate)$/.test(id)) return true;
    if (/^(goods|gift)-(input_rate|output_rate)$/.test(id)) return true;
    if (id === 'advertising_rate') return true;
    return false;
}
/**
 * A5：参数页错误态（替换原生 alert / 墓碑页）。
 * 保留顶栏，只把内容区（.pp-head / .pp-layout）藏起来，展示 #params-fatal；
 * 同时写 window.__ecomplan.error、document.title，供技能/测试读取。
 */
export function showParamsFatal(code) {
    const COPY = {
        'params-not-found': {
            title: '方案参数读取失败',
            desc: '可能是方案已被删除，或数据空间 / 方案组被移除。可以回工作台重选方案，或刷新重试。',
        },
        'init-failed': {
            title: '方案参数读取失败',
            desc: '初始化时出现异常。可以回工作台重选方案，或刷新重试。',
        },
    };
    const copy = COPY[code] || COPY['init-failed'];
    try {
        document.querySelector('.pp-head')?.setAttribute('hidden', '');
        document.querySelector('.pp-layout')?.setAttribute('hidden', '');
    } catch (error) { }
    const fatal = document.getElementById('params-fatal');
    if (fatal) {
        const title = document.getElementById('params-fatal-title');
        const desc = document.getElementById('params-fatal-desc');
        if (title) title.textContent = copy.title;
        if (desc) desc.textContent = copy.desc;
        const retry = document.getElementById('params-fatal-retry');
        if (retry) retry.onclick = () => location.reload();
        fatal.hidden = false;
    }
    document.title = `${copy.title} - 方案参数`;
    try {
        window.__ecomplan = window.__ecomplan || {};
        window.__ecomplan.ready = false;
        window.__ecomplan.error = code;
        document.body.dataset.ecomplanError = code;
    } catch (error) { }
    try { window.ecomplanDebug?.fail(code); } catch (error) { }
}

/**
 * 支出表单「来源字段」字段级校验（每单 / 部分订单 / 固定支出共用）。
 * 百分比支出必须选择来源字段，否则计算侧基数缺失 → 静默算出错误成本。
 * 传空 message 表示清除错误；样式类 pp-field-error 交 visual-impl 统一（当前内联色保证可见）。
 */
export function setExpenseBaseError(selectEl, message) {
    if (!selectEl) return;
    const group = selectEl.closest('.ui-form-group, .u-mb-3, .u-mb-2') || selectEl.parentElement;
    let errorEl = group ? group.querySelector('[data-expense-base-error]') : null;
    const isError = !!message;
    if (isError) {
        // t57：框色/底色由 CSS（body .ui-select[aria-invalid="true"]）接管，这里只留语义属性与 class
        selectEl.setAttribute('aria-invalid', 'true');
        const baseErrId = 'err-' + (selectEl.id || 'expense-base');
        if (!errorEl && group) {
            errorEl = document.createElement('p');
            errorEl.setAttribute('data-expense-base-error', '');
            errorEl.className = 'pp-field-error';
            errorEl.id = baseErrId;
            errorEl.setAttribute('role', 'alert');
            group.appendChild(errorEl);
        }
        if (errorEl) { errorEl.id = baseErrId; errorEl.textContent = message; }
        selectEl.setAttribute('aria-describedby', baseErrId);
    } else {
        selectEl.style.removeProperty('box-shadow');
        selectEl.style.removeProperty('background');
        selectEl.removeAttribute('aria-invalid');
        selectEl.removeAttribute('aria-describedby');
        if (errorEl) errorEl.remove();
    }
}

/**
 * 返回 true = 校验通过；false = 已标红/给说明并阻断提交。
 */
export function validateExpenseBaseField(selectId, isPercent) {
    const selectEl = document.getElementById(selectId);
    if (!selectEl) return true;
    const value = (selectEl.value || '').trim();
    const invalid = !!isPercent && (value === '' || value === '-');
    setExpenseBaseError(selectEl, invalid ? '类型是「百分比」时，必须选择来源字段' : '');
    if (invalid) {
        selectEl.focus();
        return false;
    }
    return true;
}
