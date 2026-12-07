/**
 * 二维热力图的并行计算：把外层轴切片，开一组 worker 分头算，再按序合并。
 *
 * 设计约束：
 *   - 只切外层轴（售价 / 单量），内层轴整段给每个 worker，保证 cells 顺序与串行一致；
 *   - 每个 worker 仍然自带进度上报（0~1），主线程按切片权重合成总进度。
 */

/**
 * 按外层轴把区间切成若干段
 * @param {Object} start 外层轴起点（Decimal）
 * @param {Object} step 外层轴步进（Decimal）
 * @param {number} count 外层轴点数
 * @param {number} poolSize 期望的 worker 数
 * @returns {Array<{index:number, start:string, end:string, cells:number}>}
 */
export function buildSlices(start, step, count, poolSize) {
    const parts = Math.max(1, Math.min(poolSize, count));
    const per = Math.ceil(count / parts);
    const slices = [];
    for (let i = 0; i < parts; i++) {
        const from = i * per;
        const to = Math.min(count - 1, from + per - 1);
        if (from > to) break;
        const sliceStart = start.plus(step.times(from));
        const sliceEnd = start.plus(step.times(to));
        slices.push({ index: i, start: sliceStart.toString(), end: sliceEnd.toString(), cells: to - from + 1 });
    }
    return slices;
}

/**
 * 计算使用的 worker 数量：留一个核给主线程，最多 8 个
 */
export function workerPoolSize() {
    const forced = new URLSearchParams(location.search).get('pool');
    if (forced) return Math.max(1, Math.min(8, parseInt(forced, 10) || 1));
    const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    return Math.max(1, Math.min(8, cores - 1));
}

/**
 * 跑一组 worker 并合并结果
 * @param {Object} cfg {
 *   workerUrl, slices, buildMessage(slice), onProgress(ratio 0~1)
 * }
 * @returns {Promise<Array>} 按切片顺序合并后的结果数组
 */
export function runWorkerPool(cfg) {
    const { workerUrl, slices, buildMessage, onProgress } = cfg;
    const total = slices.length;
    const innerTotal = slices.reduce((acc, s) => acc + s.cells, 0) || 1;
    const outputs = new Array(total);
    const weights = slices.map((s) => s.cells);
    const done = new Array(total).fill(0);
    let finished = 0;

    return new Promise((resolve, reject) => {
        const report = () => {
            if (!onProgress) return;
            const sum = done.reduce((acc, w, i) => acc + w * weights[i], 0);
            onProgress(Math.min(1, sum / innerTotal));
        };

        slices.forEach((slice, i) => {
            const worker = new Worker(workerUrl, { type: 'module' });
            worker.onerror = (error) => {
                worker.terminate();
                reject(error);
            };
            worker.onmessage = (event) => {
                const data = event.data;
                if (data && !Array.isArray(data) && data.type === 'progress') {
                    done[i] = Math.max(0, Math.min(1, data.ratio || 0));
                    report();
                    return;
                }
                outputs[i] = data || [];
                done[i] = 1;
                finished += 1;
                report();
                worker.terminate();
                if (finished === total) resolve(outputs.flat());
            };
            worker.postMessage(buildMessage(slice));
        });
    });
}
