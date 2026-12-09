/**
 * 折线分析图 · D3 渲染器（ROI / 售价 / 单量 共用；B1 视觉 + 可切换指标）
 *
 * 设计要点（作者口径：ECharts 不灵活、样式不好看，图本身没问题）：
 *   - 顶部一条 10px 胶囊色带表示「利润增长率」区间，不再用整块背景刷色；
 *   - 顶部一排指标胶囊，点哪个画哪个（金额走左轴、比率走右轴）；
 *   - 利润为主线（2px），其余为细线；面积只在利润主线上叠加；
 *   - 0 线 + 保本点竖虚线 + 峰值标注；
 *   - 悬停十字线 + 跟随卡片，只列出当前打开的指标。
 *
 * 契约：本文件只负责画；发布 __ecomplan.graph 用 buildSeries()，形状与 ECharts 版逐字段一致。
 */

const d3 = window.d3;

const INK = '#1D1D1F';
const INK2 = '#6E6E73';
const INK3 = '#86868B';
const GRID = 'rgba(29, 29, 31, .06)';
const ZERO = 'rgba(29, 29, 31, .28)';
const POS = '#1F7A4D';
const NEG = '#D5334E';

// 可切换指标：axis=money 走左轴（金额），ratio 走右轴（百分比）
const SERIES_DEFS = [
    { key: 'profit', name: '利润', axis: 'money', color: '#1D1D1F', width: 2, on: true, fill: true },
    { key: 'adCost', name: '广告费', axis: 'money', color: '#CF6A12', width: 1.5, on: false },
    { key: 'growthAmount', name: '利润增长金额', axis: 'money', color: '#8A6D1F', width: 1.25, on: false },
    { key: 'profitRate', name: '利润率', axis: 'ratio', color: '#2F6FED', width: 1.25, on: false },
    { key: 'costProfitRate', name: '成本利润率', axis: 'ratio', color: '#8B5CF6', width: 1.25, on: false },
    { key: 'adRoi', name: '推广回报率', axis: 'ratio', color: '#0E9AA7', width: 1.25, on: false },
    { key: 'growthRate', name: '利润增长率', axis: 'ratio', color: '#D5334E', width: 1.25, on: false },
    { key: 'growthAmountRate', name: '利润增长变化率', axis: 'ratio', color: '#C026D3', width: 1.25, on: false },
];

// 当前打开的指标：模块级保存，重新生成分析图时沿用上次选择
const activeKeys = new Set(SERIES_DEFS.filter((def) => def.on).map((def) => def.key));

// 利润增长率分段（红→绿：左边提升空间大，右边接近饱和）
const BUCKETS = [
    { min: 0.10, label: '≥10%', color: '#C4352F' },
    { min: 0.06, label: '10~6%', color: '#E4682F' },
    { min: 0.04, label: '6~4%', color: '#E8A33D' },
    { min: 0.02, label: '4~2%', color: '#C9B84A' },
    { min: 0.01, label: '2~1%', color: '#8FB35A' },
    { min: 0.00, label: '1~0%', color: '#4E8F5B' },
    { min: -Infinity, label: '下降', color: '#B0B5BA' },
];

function bucketOf(growth) {
    for (let i = 0; i < BUCKETS.length; i++) {
        if (growth >= BUCKETS[i].min) return BUCKETS[i];
    }
    return BUCKETS[BUCKETS.length - 1];
}

/**
 * 阶段划分：用「利润增长金额」这条曲线自身的变化率来分档
 *   增量   delta[i] = 利润[i] − 利润[i−1]
 *   变化率 rate[i]  = |(delta[i] − delta[i−1]) ÷ delta[i−1]|
 * 增量为正且逐点变小，所以变化率左大右小、天然单调，不会像"利润增长率"在保本点爆掉。
 * 每档只取「第一次低于阈值」的点作为边界。
 */
function computeIncrementAreas(points, step) {
    const { idx, rates } = computeRateSeries(points, step);

    const marks = [];
    const thresholds = [0.10, 0.06, 0.04, 0.02, 0.01];
    thresholds.forEach((t) => {
        for (let k = 1; k < rates.length; k++) {
            const r = rates[k];
            if (r === null) continue;
            if (r < t) { marks.push(idx[k]); return; }
        }
    });

    const last = points.length - 1;
    const edges = [0].concat(marks.filter((v) => v > 0).sort((a, b) => a - b));
    if (edges[edges.length - 1] !== last) edges.push(last);

    const areas = [];
    for (let k = 0; k < edges.length - 1; k++) {
        const start = edges[k];
        const end = edges[k + 1];
        if (end <= start) continue;
        let sample = 0;
        for (let k = 1; k < rates.length; k++) {
            if (idx[k] > start && rates[k] !== null) { sample = rates[k]; break; }
        }
        const bucket = bucketOf(sample);
        areas.push({ name: bucket.label, color: bucket.color, start: start, end: end });
    }
    return areas;
}

function fmtMoney(v) {
    const abs = Math.abs(v);
    const sign = v < 0 ? '-' : '';
    if (abs >= 1e8) return sign + (abs / 1e8).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + '亿';
    if (abs >= 10000) return sign + (abs / 10000).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + '万';
    return sign + Math.round(abs).toLocaleString('zh-CN');
}

function fmtMoneyFull(v) {
    return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 精度等级：0.0001% → 4、0.001% → 3、0.01% → 2、0.1% → 1、1% → 0 */
function precisionLevel(fraction) {
    return Math.round(-Math.log10(fraction * 100));
}
function fmtPercent(v) {
    return (v * 100).toFixed(2) + '%';
}

/** 从 Entity_PlanReport 数组构建与 ECharts 版完全一致的 series 形状（用于发布 __ecomplan.graph） */
export function buildLineSeries(results, xOf, opts = {}) {
    const x = results.map(xOf);
    const adName = '广告：' + (results[0].modelReportAdvertising.广告名称 ?? '');
    const allowed = opts.seriesNames ? new Set(opts.seriesNames) : null;
    const candidates = [
        { name: '利润', read: (item) => item.modelReportExt.利润.toNumber() },
        { name: adName, read: (item) => item.modelReportAdvertising.广告费用_有效成本.toNumber() },
        { name: '利润率', read: (item) => item.modelReportExt.利润率.toNumber() },
        { name: '成本利润率', read: (item) => item.modelReportExt.资本回报率.toNumber() },
        { name: '推广回报率', read: (item) => item.modelReportExt.推广回报率.toNumber() },
        { name: '利润增长金额', read: (item) => item.modelReportExt.利润增长金额.toNumber() },
        { name: '利润增长率', read: (item) => item.modelReportExt.利润增长率.toNumber() },
    ];
    const series = candidates
        .filter((c) => !allowed || allowed.has(c.name) || (allowed.has('广告') && c.name === adName))
        .map((c) => ({ name: c.name, data: results.map(c.read) }));
    return { x, series };
}

function buildPoints(results, xOf) {
    const num = (value) => (value && typeof value.toNumber === 'function' ? value.toNumber() : null);
    return results.map((item) => ({
        x: xOf(item),
        profit: item.modelReportExt.利润.toNumber(),
        adCost: item.modelReportAdvertising.广告费用_有效成本.toNumber(),
        growthAmount: num(item.modelReportExt.利润增长金额),
        profitRate: item.modelReportExt.利润率.toNumber(),
        costProfitRate: item.modelReportExt.资本回报率.toNumber(),
        adRoi: num(item.modelReportExt.推广回报率),
        growthRate: num(item.modelReportExt.利润增长率),
        growthAmountRate: null,
    }));
}

/**
 * 利润增长变化率：先按 0.1 的 X 轴网格抽样（步进更细时按比例抽点），
 * 再算 |(本步增量 − 上一步增量) ÷ 上一步增量|，保证不同步进下口径一致。
 */
function computeRateSeries(points, step) {
    const ratio = Math.max(1, Math.round(0.1 / (step || 0.1)));
    const idx = [];
    for (let i = 0; i < points.length; i += ratio) idx.push(i);
    if (idx.length && idx[idx.length - 1] !== points.length - 1) idx.push(points.length - 1);

    const rates = idx.map(() => null);
    for (let k = 1; k < idx.length; k++) {
        const cur = points[idx[k]].profit - points[idx[k - 1]].profit;
        const prev = k > 1 ? points[idx[k - 1]].profit - points[idx[k - 2]].profit : null;
        rates[k] = (prev === null || prev === 0) ? null : Math.abs((cur - prev) / prev);
    }
    return { idx, rates };
}

/** 把变化率写回抽样点，其余点保持 null（折线自动断开） */
function fillGrowthAmountRate(points, step) {
    points.forEach((p) => { p.growthAmountRate = null; });
    const { idx, rates } = computeRateSeries(points, step);
    idx.forEach((pointIndex, k) => { points[pointIndex].growthAmountRate = rates[k]; });
}

/**
 * 渲染 ROI 图
 * @param {HTMLElement} container 容器（#roi-graph-container）
 * @param {Array} results Entity_PlanReport 数组
 * @returns {{x:number[], series:Array}} 供发布 __ecomplan.graph 用
 */
export function renderLineGraph(container, results, opts) {
    const built = buildLineSeries(results, opts.xOf, { seriesNames: opts.seriesNames });
    if (!container || !built.x.length) return built;
    container.innerHTML = '';
    container.style.position = 'relative';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';

    const points = buildPoints(results, opts.xOf);
    const stepValue = opts.stepValue || 0.1;
    fillGrowthAmountRate(points, stepValue);
    const active = activeKeys;
    const hidden = new Set(opts.hiddenKeys || []);
    const defs = SERIES_DEFS.filter((def) => !hidden.has(def.key));
    const showStrip = opts.showStrip !== false;
    const xTickDecimals = Number.isFinite(opts.xTickDecimals) ? opts.xTickDecimals : 1;
    const xDecimals = Number.isFinite(opts.xDecimals) ? opts.xDecimals : 2;
    // 整数轴（单量）用千分位；小数轴（售价 / ROI）保持原来的小数格式
    const fmtX = (v) => (xDecimals === 0 ? Number(v).toLocaleString('zh-CN') : Number(v).toFixed(xDecimals));
    const fmtXTick = (v) => {
        if (xTickDecimals !== 0) return Number(v).toFixed(xTickDecimals);
        // 整数轴（单量）用 万 / 亿 压缩，压缩后的数字本身仍保留千分位：1,000万
        const n = Number(v);
        const abs = Math.abs(n);
        if (abs >= 1e8) return (n / 1e8).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + '亿';
        if (abs >= 1e4) return (n / 1e4).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + '万';
        return n.toLocaleString('zh-CN');
    };

    // 指标胶囊
    const chips = document.createElement('div');
    chips.className = 'rg-chips';
    container.appendChild(chips);

    const wrap = document.createElement('div');
    wrap.className = 'rg-svg-wrap';
    container.appendChild(wrap);

    const renderChips = () => {
        chips.innerHTML = '';
        defs.forEach((def) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'rg-chip' + (active.has(def.key) ? ' is-on' : '');
            btn.innerHTML = '<i style="background:' + def.color + '"></i>' + def.name;
            btn.addEventListener('click', () => {
                if (active.has(def.key)) { active.delete(def.key); } else { active.add(def.key); }
                if (!active.size) active.add('profit');
                renderChips();
                draw();
            });
            chips.appendChild(btn);
        });
    };

    const draw = () => {
        wrap.innerHTML = '';
        const totalW = wrap.clientWidth || container.clientWidth || 900;
        const totalH = wrap.clientHeight || 520;
        const width = Math.max(640, totalW);
        const height = Math.max(320, totalH);
        const margin = { top: showStrip ? 58 : 28, right: 66, bottom: 40, left: 92 };
        const innerW = width - margin.left - margin.right;
        const innerH = height - margin.top - margin.bottom;

        const moneyDefs = defs.filter(d => d.axis === 'money' && active.has(d.key));
        const ratioDefs = defs.filter(d => d.axis === 'ratio' && active.has(d.key));

        const moneyVals = [];
        moneyDefs.forEach(d => points.forEach(p => { if (p[d.key] !== null) moneyVals.push(p[d.key]); }));
        const ratioVals = [];
        ratioDefs.forEach(d => points.forEach(p => { if (p[d.key] !== null) ratioVals.push(p[d.key]); }));

        const moneyLo = Math.min(0, d3.min(moneyVals));
        const moneyHi = Math.max(0, d3.max(moneyVals));
        const moneyPad = (moneyHi - moneyLo) * 0.08 || 1;
        const [m0, m1] = d3.nice(moneyLo - moneyPad, moneyHi + moneyPad, 5);
        const ratioLo = Math.min(0, d3.min(ratioVals));
        const ratioHi = Math.max(0, d3.max(ratioVals));
        const ratioPad = (ratioHi - ratioLo) * 0.08 || 0.01;
        const [r0, r1] = d3.nice(ratioLo - ratioPad, ratioHi + ratioPad, 5);

        const sx = d3.scaleLinear()
            .domain([points[0].x, points[points.length - 1].x])
            .range([0, innerW]);
        const sy = d3.scaleLinear().domain([m0, m1]).range([innerH, 0]);
        const sr = d3.scaleLinear().domain([r0, r1]).range([innerH, 0]);

        const svg = d3.select(wrap).append('svg')
            .attr('width', width).attr('height', height)
            .attr('viewBox', `0 0 ${width} ${height}`)
            .style('display', 'block');

        const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

        // 顶部胶囊色带：按「利润增长金额」变化率划出的阶段（可由 opts.showStrip 关闭）
        if (showStrip) {
            const stripY = -44;
            const stripH = 10;
            computeIncrementAreas(points, stepValue).forEach((area) => {
                const x0 = sx(points[area.start].x);
                const x1 = sx(points[Math.min(area.end, points.length - 1)].x);
                const w = Math.max(3, x1 - x0 - 1.5);
                g.append('rect')
                    .attr('x', x0).attr('y', stripY)
                    .attr('width', w).attr('height', stripH)
                    .attr('rx', stripH / 2).attr('fill', area.color).attr('opacity', 0.9);
                if (w > 34) {
                    g.append('text')
                        .attr('x', x0 + w / 2).attr('y', stripY - 6)
                        .attr('text-anchor', 'middle')
                        .attr('font-size', 10).attr('fill', INK3)
                        .text(area.name);
                }
            });
        }

        // 横向网格 + 左轴（金额）
        sy.ticks(5).forEach(t => {
            g.append('line')
                .attr('x1', 0).attr('x2', innerW)
                .attr('y1', sy(t)).attr('y2', sy(t))
                .attr('stroke', GRID);
            g.append('text')
                .attr('x', -14).attr('y', sy(t) + 4)
                .attr('text-anchor', 'end')
                .attr('font-size', 11).attr('fill', INK3)
                .attr('font-variant-numeric', 'tabular-nums')
                .text(fmtMoney(t));
        });
        g.append('text')
            .attr('x', -14).attr('y', -22).attr('text-anchor', 'end')
            .attr('font-size', 11).attr('fill', INK3).text('金额');

        // 右轴（比率）
        if (ratioDefs.length) {
            sr.ticks(4).forEach(t => {
                g.append('text')
                    .attr('x', innerW + 14).attr('y', sr(t) + 4)
                    .attr('font-size', 11).attr('fill', INK3)
                    .text((t * 100).toFixed(0) + '%');
            });
            g.append('text')
                .attr('x', innerW + 14).attr('y', -22)
                .attr('font-size', 11).attr('fill', INK3).text('比率');
        }

        // 0 线
        if (m0 < 0 && m1 > 0) {
            g.append('line')
                .attr('x1', 0).attr('x2', innerW)
                .attr('y1', sy(0)).attr('y2', sy(0))
                .attr('stroke', ZERO).attr('stroke-width', 1);
        }

        // 利润面积（正/负分色）
        if (active.has('profit')) {
            const area = d3.area().x(d => sx(d.x)).y0(sy(0)).y1(d => sy(d.profit)).curve(d3.curveMonotoneX);
            const clipId = 'line-pos-' + Math.random().toString(36).slice(2, 8);
            const clipNegId = clipId + '-neg';
            const defs = svg.append('defs');
            defs.append('clipPath').attr('id', clipId)
                .append('rect').attr('x', 0).attr('y', 0).attr('width', innerW).attr('height', Math.max(0, sy(0)));
            defs.append('clipPath').attr('id', clipNegId)
                .append('rect').attr('x', 0).attr('y', sy(0)).attr('width', innerW).attr('height', Math.max(0, innerH - sy(0)));
            g.append('path').datum(points).attr('d', area).attr('fill', POS).attr('opacity', 0.10).attr('clip-path', `url(#${clipId})`);
            g.append('path').datum(points).attr('d', area).attr('fill', NEG).attr('opacity', 0.10).attr('clip-path', `url(#${clipNegId})`);
        }

        // 各指标线
        defs.forEach((def) => {
            if (!active.has(def.key)) return;
            const scale = def.axis === 'money' ? sy : sr;
            const seriesPoints = def.key === 'growthAmountRate'
                ? points.filter((p) => p.growthAmountRate !== null)
                : points;
            const line = d3.line().defined(d => d[def.key] !== null && d[def.key] !== undefined).x(d => sx(d.x)).y(d => scale(d[def.key])).curve(d3.curveMonotoneX);
            g.append('path').datum(seriesPoints).attr('d', line)
                .attr('fill', 'none').attr('stroke', def.color)
                .attr('stroke-width', def.width)
                .attr('opacity', def.fill ? 1 : 0.75)
                .attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
        });

        // 当前方案参数所在位置（ROI / 售价 / 单量的实际取值）
        if (opts.currentMark && Number.isFinite(opts.currentMark.value)) {
            const markX = opts.currentMark.value;
            const inRange = markX >= points[0].x && markX <= points[points.length - 1].x;
            if (inRange) {
                const cx = sx(markX);
                g.append('line')
                    .attr('x1', cx).attr('x2', cx)
                    .attr('y1', 0).attr('y2', innerH)
                    .attr('stroke', '#2F6FED').attr('stroke-width', 1.5)
                    .attr('stroke-dasharray', '5 4').attr('opacity', 0.85);
                g.append('text')
                    .attr('x', cx + 6).attr('y', 12)
                    .attr('font-size', 11).attr('fill', '#2F6FED')
                    .text(opts.currentMark.text != null ? opts.currentMark.text : opts.currentMark.label + ' ' + markX.toFixed(xDecimals));
            }
        }

        // 保本点 + 峰值（只在利润开着时给）
        if (active.has('profit')) {
            let breakEven = null;
            for (let i = 1; i < points.length; i++) {
                if ((points[i - 1].profit < 0 && points[i].profit >= 0) || (points[i - 1].profit > 0 && points[i].profit <= 0)) {
                    breakEven = points[i];
                    break;
                }
            }
            if (breakEven) {
                g.append('line')
                    .attr('x1', sx(breakEven.x)).attr('x2', sx(breakEven.x))
                    .attr('y1', 0).attr('y2', innerH)
                    .attr('stroke', 'rgba(0, 0, 0, .18)').attr('stroke-dasharray', '3 4');
                g.append('text')
                    .attr('x', sx(breakEven.x) + 6).attr('y', innerH - 12)
                    .attr('font-size', 11).attr('fill', INK3)
                    .text('保本 ' + opts.xLabel + ' ' + fmtX(breakEven.x));
            }
            const peak = points.reduce((a, b) => (b.profit > a.profit ? b : a), points[0]);
            g.append('circle').attr('cx', sx(peak.x)).attr('cy', sy(peak.profit)).attr('r', 4)
                .attr('fill', '#fff').attr('stroke', POS).attr('stroke-width', 2);
            const peakNearRight = sx(peak.x) > innerW - 120;
            g.append('text')
                .attr('x', peakNearRight ? sx(peak.x) - 8 : sx(peak.x))
                .attr('y', sy(peak.profit) - 12)
                .attr('text-anchor', peakNearRight ? 'end' : 'middle')
                .attr('font-size', 11).attr('fill', POS).attr('font-weight', 600)
                .text('峰值 ' + fmtMoneyFull(peak.profit));
        }

        // 页面自定义标注（可选）：渲染器把坐标系交给调用方，标注随缩放/指标切换一起重绘
        if (typeof opts.overlay === 'function') {
            opts.overlay({ g, sx, sy, sr, points, innerW, innerH, margin, width, height, active });
        }

        // 增长金额变化率：按回升幅度阈值标出「首个抖动点」
        if (active.has('growthAmountRate')) {
            const thresholds = [0.000001, 0.00001, 0.0001, 0.001, 0.01];
            const sampled = computeRateSeries(points, stepValue);
            const marks = [];
            thresholds.forEach((t) => {
                for (let k = 1; k < sampled.rates.length; k++) {
                    const prevRate = sampled.rates[k - 1];
                    const rate = sampled.rates[k];
                    if (prevRate === null || rate === null) continue;
                    if (rate - prevRate >= t) {
                        marks.push({ threshold: t, point: points[sampled.idx[k]], rate: rate });
                        return;
                    }
                }
            });
            // 同一个点命中多个阈值时，只保留最大的那个阈值（该点按"最大突破精度"计）
            const byPoint = new Map();
            marks.forEach((mark) => {
                const key = mark.point.x.toFixed(4);
                const prev = byPoint.get(key);
                if (!prev || mark.threshold > prev.threshold) byPoint.set(key, mark);
            });
            const merged = [...byPoint.values()].sort((a, b) => a.point.x - b.point.x);

            merged.forEach((mark, k) => {
                const x = sx(mark.point.x);
                const y = sr(mark.rate);
                g.append('line')
                    .attr('x1', x).attr('x2', x)
                    .attr('y1', 0).attr('y2', innerH)
                    .attr('stroke', '#C026D3').attr('stroke-dasharray', '3 4').attr('opacity', 0.3);
                g.append('circle')
                    .attr('cx', x).attr('cy', y).attr('r', 4)
                    .attr('fill', '#fff').attr('stroke', '#C026D3').attr('stroke-width', 2);
                g.append('text')
                    .attr('x', x + 7).attr('y', k % 2 === 0 ? y - 8 : y + 16)
                    .attr('font-size', 10).attr('fill', '#C026D3')
                    .text(String(precisionLevel(mark.threshold)));
            });
        }

        // X 轴刻度
        sx.ticks(8).forEach(t => {
            g.append('text')
                .attr('x', sx(t)).attr('y', innerH + 22)
                .attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', INK3)
                .attr('font-variant-numeric', 'tabular-nums')
                .text(fmtXTick(t));
        });
        g.append('text')
            .attr('x', innerW / 2).attr('y', innerH + 40)
            .attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', INK3).text(opts.xLabel);

        // 悬停：十字线 + 卡片（只列当前打开的指标）
        const hoverLine = g.append('line').attr('y1', 0).attr('y2', innerH)
            .attr('stroke', 'rgba(0,0,0,.16)').attr('stroke-dasharray', '3 3').style('display', 'none');
        const hoverDot = g.append('circle').attr('r', 4)
            .attr('fill', INK).attr('stroke', '#fff').attr('stroke-width', 2).style('display', 'none');
        const tip = document.createElement('div');
        tip.style.cssText = 'position:absolute;pointer-events:none;opacity:0;transition:opacity .12s ease-out;' +
            'background:#fff;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);padding:10px 12px;' +
            'font-size:12px;line-height:1.6;color:' + INK + ';z-index:5;white-space:nowrap;';
        wrap.appendChild(tip);

        g.append('rect')
            .attr('x', 0).attr('y', 0).attr('width', innerW).attr('height', innerH)
            .attr('fill', 'transparent')
            .on('mousemove', function (event) {
                const [mx] = d3.pointer(event, this);
                const xAt = sx.invert(mx);
                let nearest = points[0];
                let best = Infinity;
                points.forEach(p => {
                    const d = Math.abs(p.x - xAt);
                    if (d < best) { best = d; nearest = p; }
                });
                const cx = sx(nearest.x);
                hoverLine.attr('x1', cx).attr('x2', cx).style('display', null);
                if (active.has('profit')) {
                    hoverDot.attr('cx', cx).attr('cy', sy(nearest.profit)).style('display', null);
                } else {
                    hoverDot.style('display', 'none');
                }
                const rows = ['<div style="color:' + INK3 + '">' + opts.xLabel + ' ' + fmtX(nearest.x) + '</div>'];
                defs.forEach((def) => {
                    const val = def.axis === 'money' ? fmtMoneyFull(nearest[def.key]) : fmtPercent(nearest[def.key]);
                    rows.push('<div><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:' + def.color + ';margin-right:6px"></span>' + def.name + ' ' + val + '</div>');
                });
                tip.innerHTML = rows.join('');
                tip.style.opacity = '1';
                const left = margin.left + cx + 14;
                const top = margin.top + (active.has('profit') ? sy(nearest.profit) - 20 : 30);
                tip.style.left = Math.min(left, width - 200) + 'px';
                tip.style.top = Math.max(8, top) + 'px';
            })
            .on('mouseleave', () => {
                hoverLine.style('display', 'none');
                hoverDot.style('display', 'none');
                tip.style.opacity = '0';
            });
    };

    renderChips();
    draw();
    if (typeof ResizeObserver === 'function') {
        let lastW = wrap.clientWidth;
        const ro = new ResizeObserver(() => {
            if (Math.abs(wrap.clientWidth - lastW) < 8) return;
            lastW = wrap.clientWidth;
            draw();
        });
        ro.observe(wrap);
    }
    return built;
}
