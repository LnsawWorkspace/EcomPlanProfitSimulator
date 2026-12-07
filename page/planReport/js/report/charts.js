/**
 * 报告页瀑布图绘制（从 planReport.js 迁出，绘制逻辑一字未改）
 * 依赖页面全局 d3；数据色统一走 CSS token（--rp-data-*），fallback 仅兜底。
 */
// 数据色取值：优先读 CSS 的 --rp-data-*（visual-impl 在 planReport-b1.css 落地），
// 未落地或取不到时用 palette-v1.md 的同值兜底，保证不出现透明/黑色块。
const REPORT_PALETTE_CACHE = new Map();
export function reportPalette(name, fallback) {
    if (!REPORT_PALETTE_CACHE.has(name)) {
        const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        REPORT_PALETTE_CACHE.set(name, value || fallback);
    }
    return REPORT_PALETTE_CACHE.get(name);
}

export function waterfallColor(type) {
    // 瀑布图数据色统一走 CSS token（--rp-data-*）；fallback 只为 CSS 变量取不到时兜底
    if (type === 'income') return reportPalette('--rp-data-revenue', '#0071E3');
    if (type === 'loss') return reportPalette('--rp-data-loss', '#D70015');
    if (type === 'profit') return reportPalette('--rp-data-profit-pos', '#1F7A4D');
    // “其它/无数据”类目：不再用轨道/连接线中性色 #C7C7CC，改用数据色 --rp-data-zero
    return reportPalette('--rp-data-zero', '#848A90');
}


/**
 * 瀑布图的 0 点垂直辅助线 + 底部「0」刻度
 * 有负数时（例如亏损方案的利润柱、越过 0 点的成本柱），靠这条线判断柱子在哪一侧。
 * 必须最先画，避免压住柱子与连接线。
 */
function appendZeroAxis(chart, x, rowsHeight) {
    chart.append('line')
        .attr('class', 'wf-zero-axis')
        .attr('x1', x(0)).attr('x2', x(0))
        .attr('y1', 0).attr('y2', rowsHeight)
        .attr('stroke', '#C7C7CC')
        .attr('stroke-width', 1);
    chart.append('text')
        .attr('class', 'wf-zero-label')
        .attr('x', x(0)).attr('y', rowsHeight + 14)
        .attr('text-anchor', 'middle')
        .attr('font-family', 'Sarasa Mono SC, monospace')
        .attr('font-size', 10)
        .attr('fill', '#86868B')
        .text('0');
}

export function drawHorizontalCompactWaterfall(selector, data) {
    if (!data || !data.length) return;
    const el = d3.select(selector);
    el.selectAll('*').remove();
    const width = 820;
    const rowH = 34;
    const margin = { top: 6, right: 108, bottom: 20, left: 104 };
    const height = data.length * rowH + margin.top + margin.bottom;
    const innerW = width - margin.left - margin.right;
    const values = data.flatMap((d) => [d.start, d.end]);
    const minValue = Math.min(0, d3.min(values));
    const maxValue = Math.max(0, d3.max(values));
    const padding = (maxValue - minValue) * 0.05 || 100;
    const x = d3.scaleLinear().domain([minValue - padding, maxValue + padding]).range([0, innerW]);
    const svg = el.attr('viewBox', '0 0 ' + width + ' ' + height).attr('preserveAspectRatio', 'xMidYMid meet');
    const chart = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    // 0 点垂直辅助线（先画，压在柱子下面）：有负数时靠它判断柱子是否越过 0 点
    appendZeroAxis(chart, x, data.length * rowH);

    // 瀑布阶梯连接线：细虚线，不加端点
    data.slice(0, -1).forEach((d, i) => {
        const next = data[i + 1];
        const y1 = i * rowH + rowH / 2;
        const y2 = (i + 1) * rowH + rowH / 2;
        chart.append('line')
            .attr('x1', x(d.end)).attr('x2', x(d.end))
            .attr('y1', y1).attr('y2', y2)
            .attr('stroke', '#D2D2D7').attr('stroke-width', 1).attr('stroke-dasharray', '3 4');
        if (next.label !== '利润' && Math.abs(x(next.start) - x(d.end)) > 0.5) {
            chart.append('line')
                .attr('x1', x(d.end)).attr('x2', x(next.start))
                .attr('y1', y2).attr('y2', y2)
                .attr('stroke', '#D2D2D7').attr('stroke-width', 1).attr('stroke-dasharray', '3 4');
        }
    });

    const rows = chart.selectAll('g.wf-row').data(data).join('g').attr('class', 'wf-row')
        .attr('transform', (d, i) => 'translate(0,' + (i * rowH) + ')');
    rows.append('rect')
        .attr('x', (d) => x(Math.min(d.start, d.end)))
        .attr('y', 7)
        .attr('width', (d) => Math.max(1, Math.abs(x(d.end) - x(d.start))))
        .attr('height', 16)
        .attr('rx', 3)
        .attr('fill', (d) => waterfallColor(d.type));
    rows.append('text')
        .attr('x', -margin.left).attr('y', 19).attr('text-anchor', 'start')
        .attr('font-family', 'Sarasa Mono SC, monospace').attr('font-size', 12).attr('fill', '#6E6E73')
        .text((d) => d.label);
    rows.append('text')
        .attr('x', innerW + margin.right - 10).attr('y', 19).attr('text-anchor', 'end')
        .attr('font-family', 'Sarasa Mono SC, monospace').attr('font-size', 12).attr('font-weight', 500)
        .attr('fill', (d) => d.type === 'loss' || d.type === 'cost' ? reportPalette('--rp-data-loss', '#D5334E') : '#1D1D1F')
        .text((d) => {
            const amount = Math.abs(d.end - d.start);
            const isIncome = d.type === 'income' || (d.type === 'profit' && d.end >= 0);
            return (isIncome ? '¥' : '-') + amount.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
        });
}


export function drawHorizontalWaterfall(container, data) {
    if (!container) return;
    container.innerHTML = '';
    if (!data || !data.length) return;
    const width = Math.max(640, container.clientWidth || 900);
    const rowH = 34;
    const margin = { top: 6, right: 140, bottom: 20, left: 180 };
    const height = data.length * rowH + margin.top + margin.bottom;
    const innerW = width - margin.left - margin.right;
    const values = data.flatMap((d) => [d.start, d.end]);
    const minValue = Math.min(0, d3.min(values));
    const maxValue = Math.max(0, d3.max(values));
    const padding = (maxValue - minValue) * 0.06 || 100;
    const x = d3.scaleLinear().domain([minValue - padding, maxValue + padding]).range([0, innerW]);

    const svg = d3.select(container).append('svg')
        .attr('viewBox', '0 0 ' + width + ' ' + height)
        .attr('preserveAspectRatio', 'xMidYMid meet');
    const chart = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    // 0 点垂直辅助线（与主图一致）
    appendZeroAxis(chart, x, data.length * rowH);

    data.slice(0, -1).forEach((d, i) => {
        const next = data[i + 1];
        const y1 = i * rowH + rowH / 2;
        const y2 = (i + 1) * rowH + rowH / 2;
        chart.append('line')
            .attr('x1', x(d.end)).attr('x2', x(d.end))
            .attr('y1', y1).attr('y2', y2)
            .attr('stroke', '#D2D2D7').attr('stroke-width', 1).attr('stroke-dasharray', '3 4');
        if (next.label !== '利润' && Math.abs(x(next.start) - x(d.end)) > 0.5) {
            chart.append('line')
                .attr('x1', x(d.end)).attr('x2', x(next.start))
                .attr('y1', y2).attr('y2', y2)
                .attr('stroke', '#D2D2D7').attr('stroke-width', 1).attr('stroke-dasharray', '3 4');
        }
    });

    const rows = chart.selectAll('g.wf-row').data(data).join('g').attr('class', 'wf-row')
        .attr('transform', (d, i) => 'translate(0,' + (i * rowH) + ')');
    rows.append('rect')
        .attr('x', (d) => x(Math.min(d.start, d.end)))
        .attr('y', 7)
        .attr('width', (d) => Math.max(1, Math.abs(x(d.end) - x(d.start))))
        .attr('height', 16)
        .attr('rx', 3)
        .attr('fill', (d) => waterfallColor(d.type));
    rows.append('text')
        .attr('x', -margin.left).attr('y', 19).attr('text-anchor', 'start')
        .attr('font-family', 'Sarasa Mono SC, monospace').attr('font-size', 12).attr('fill', '#6E6E73')
        .text((d) => d.label);
    rows.append('text')
        .attr('x', innerW + margin.right - 10).attr('y', 19).attr('text-anchor', 'end')
        .attr('font-family', 'Sarasa Mono SC, monospace').attr('font-size', 12).attr('font-weight', 500)
        .attr('fill', (d) => d.type === 'loss' || d.type === 'cost' || d.end < d.start ? reportPalette('--rp-data-loss', '#D5334E') : '#1D1D1F')
        .text((d) => {
            const amount = Math.abs(d.end - d.start);
            const negative = d.type === 'loss' || d.type === 'cost' || d.end < d.start;
            return (negative ? '-' : '') + amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        });
}

/** 渲染收入-成本瀑布图（主图） */
export function showRevenueAndCostWaterfallChart(data) {
    drawHorizontalCompactWaterfall('#revenueAndCostWaterfallChart', data);
}

/** 渲染瀑布明细（弹层） */
export function showWaterfallDetail(data, container) {
    drawHorizontalWaterfall(container, data);
}
