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

// 成本按类别取色：单方案报告用「商品成本」，汇总报告用「商品：名称」，都归到同一族色
function costColorByLabel(label) {
    const name = String(label || '');
    if (name.startsWith('商品')) return '#CF6A12';
    if (name.startsWith('赠品')) return '#E8A33D';
    if (name.startsWith('广告')) return '#8B5CF6';
    if (name.startsWith('每单支出') || name.startsWith('费用：')) return '#0E9AA7';
    if (name.startsWith('部分订单')) return '#14B8A6';
    if (name.startsWith('固定支出')) return '#64748B';
    return null;
}
// 每种支出一个颜色（同类钱用同一色系）+ 悬停浮层：显示这一步扣完还剩多少
const COST_COLORS = {
    '商品成本': '#CF6A12',
    '赠品成本': '#E8A33D',
    '广告费': '#8B5CF6',
    '每单支出': '#0E9AA7',
    '部分订单支出': '#14B8A6',
    '固定支出': '#64748B',
};

function wfTooltip() {
    let tip = document.getElementById('wf-tooltip');
    if (!tip) {
        tip = document.createElement('div');
        tip.id = 'wf-tooltip';
        document.body.appendChild(tip);
    }
    Object.assign(tip.style, {
        position: 'fixed', zIndex: '9999', pointerEvents: 'none',
        background: 'rgba(29,29,31,.96)', color: '#fff',
        font: '12px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
        padding: '8px 10px', borderRadius: '8px', maxWidth: '280px',
        boxShadow: '0 8px 24px rgba(0,0,0,.18)', opacity: '0',
        transition: 'opacity .12s ease-out', whiteSpace: 'nowrap',
    });
    return tip;
}

const wfMoney = (value) => '¥' + Math.abs(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wfPct = (value) => { const p = value * 100; return (p < 0 ? '−' : '') + Math.abs(p).toFixed(1) + '%'; };
const wfSigned = (value) => (value < 0 ? '−' : '') + wfMoney(value);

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

    // 0 点辅助线
    chart.append('line')
        .attr('class', 'wf-zero-axis')
        .attr('x1', x(0)).attr('x2', x(0))
        .attr('y1', 0).attr('y2', data.length * rowH)
        .attr('stroke', reportPalette('--rp-line-2', '#C7C7CC')).attr('stroke-width', 1);

    const rows = chart.selectAll('g.wf-row').data(data).join('g').attr('class', 'wf-row')
        .attr('transform', (d, i) => 'translate(0,' + (i * rowH) + ')');

    // 悬停高亮底带：鼠标在哪一行，那一行整条亮起来（默认透明）
    rows.append('rect')
        .attr('class', 'wf-row-band')
        .attr('x', -margin.left + 2)
        .attr('y', 0)
        .attr('width', width - 4)
        .attr('height', rowH)
        .attr('rx', 0)
        .attr('fill', (d) => (d.type === 'cost'
            ? (costColorByLabel(d.label) || COST_COLORS[d.label] || reportPalette('--rp-data-zero', '#848A90'))
            : waterfallColor(d.type)))
        .attr('opacity', 0);

    // 悬停时左侧竖色条（用这一行自己的颜色）
    rows.append('rect')
        .attr('class', 'wf-row-accent')
        .attr('x', -margin.left + 3)
        .attr('y', 6)
        .attr('width', 2)
        .attr('height', rowH - 12)
        .attr('rx', 0)
        .attr('fill', (d) => (d.type === 'cost'
            ? (costColorByLabel(d.label) || COST_COLORS[d.label] || reportPalette('--rp-data-zero', '#848A90'))
            : waterfallColor(d.type)))
        .attr('opacity', 0);

    const bars = rows.append('rect')
        .attr('class', 'wf-bar')
        .attr('x', (d) => x(Math.min(d.start, d.end)))
        .attr('y', 7)
        .attr('width', (d) => Math.max(1, Math.abs(x(d.end) - x(d.start))))
        .attr('height', 16)
        .attr('rx', 3)
        .attr('fill', (d) => (d.type === 'cost'
            ? (costColorByLabel(d.label) || COST_COLORS[d.label] || reportPalette('--rp-data-zero', '#848A90'))
            : waterfallColor(d.type)));

    rows.append('text')
        .attr('x', -margin.left + 14).attr('y', 19).attr('text-anchor', 'start')
        .attr('font-family', 'Sarasa Mono SC, monospace').attr('font-size', 12).attr('fill', '#6E6E73')
        .text((d) => d.label);

    rows.append('text')
        .attr('x', innerW + margin.right - 10).attr('y', 19).attr('text-anchor', 'end')
        .attr('font-family', 'Sarasa Mono SC, monospace').attr('font-size', 12).attr('font-weight', 500)
        .attr('fill', (d) => (d.type === 'loss' || d.type === 'cost' ? reportPalette('--rp-data-loss', '#D5334E') : '#1D1D1F'))
        .text((d) => {
            const amount = Math.abs(d.end - d.start);
            const isIncome = d.type === 'income' || (d.type === 'profit' && d.end >= 0);
            return (isIncome ? '¥' : '-') + amount.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
        });

    // ---------- 悬停浮层 ----------
    const income = data.find((d) => d.type === 'income');
    const incomeValue = income ? income.end : maxValue;
    const tip = wfTooltip();

    const describe = (d, index) => {
        const amount = Math.abs(d.end - d.start);
        if (d.type === 'income') {
            return [
                `<b>收入</b>　${wfMoney(d.end)}`,
                `<span style="opacity:.7">销售额扣掉退款、再剥掉销项税之后的钱</span>`,
                `占付款金额 ${wfPct(d.end / incomeValue)}`,
            ];
        }
        if (d.type === 'profit' || d.type === 'loss') {
            const rate = incomeValue ? d.end / incomeValue : 0;
            const costTotal = Math.abs(d.end - incomeValue);
            return [
                `<b>${d.type === 'loss' ? '亏损' : '利润'}</b>　${wfSigned(d.end)}`,
                `利润率（占收入）　${wfPct(rate)}`,
                `收入 ${wfMoney(incomeValue)} − 总成本 ${wfMoney(costTotal)}`,
            ];
        }
        const before = d.start;
        const after = d.end;
        const share = incomeValue ? amount / incomeValue : 0;
        const squeeze = before > 0 ? amount / before : 0;
        const rowsOut = [
            `<b>${d.label}</b>　−${wfMoney(amount)}`,
            `占收入 ${wfPct(share)}`,
            `扣完还剩 <b>${wfSigned(after)}</b>（占收入 ${wfPct(incomeValue ? after / incomeValue : 0)}）`,
        ];
        // 第一笔支出的上一行就是「收入」，既没有「剩余」可言，占比又和上一行「占收入」完全重复：跳过
        if (before > 0 && index > 1) {
            rowsOut.push(`吃掉上一行剩余的 ${wfPct(squeeze)}`);
        }
        return rowsOut;
    };


    const linkLayer = chart.append('g').attr('class', 'wf-links').style('pointer-events', 'none');
    // 0 基线：底端补刻度与单位，别只剩一条线
    const axisBottom = data.length * rowH;
    chart.append('line')
        .attr('x1', x(0)).attr('x2', x(0))
        .attr('y1', axisBottom).attr('y2', axisBottom + 4)
        .attr('stroke', reportPalette('--rp-ink3', '#76767B')).attr('stroke-width', 1);
    chart.append('text')
        .attr('x', x(0)).attr('y', axisBottom + 15)
        .attr('text-anchor', 'middle')
        .attr('font-family', 'Sarasa Mono SC, monospace')
        .attr('font-size', 10)
        .attr('fill', reportPalette('--rp-ink3', '#76767B'))
        .text('¥0');
    // 阶梯连接线：画在行之上（行底带不会压住虚线），且不吃鼠标事件
    data.slice(0, -1).forEach((d, i) => {
        const next = data[i + 1];
        const y1 = i * rowH + rowH / 2;
        const y2 = (i + 1) * rowH + rowH / 2;
        linkLayer.append('line')
            .attr('x1', x(d.end)).attr('x2', x(d.end))
            .attr('y1', y1).attr('y2', y2)
            .attr('stroke', (d) => { const n = data[i + 1]; return (n.type === 'cost' ? (costColorByLabel(n.label) || COST_COLORS[n.label] || '#848A90') : waterfallColor(n.type)); })
            .attr('stroke-opacity', 0.42).attr('stroke-width', 1).attr('stroke-dasharray', '3 4');
        if (next.label !== '利润' && Math.abs(x(next.start) - x(d.end)) > 0.5) {
            linkLayer.append('line')
                .attr('x1', x(d.end)).attr('x2', x(next.start))
                .attr('y1', y2).attr('y2', y2)
                .attr('stroke', (d) => { const n = data[i + 1]; return (n.type === 'cost' ? (costColorByLabel(n.label) || COST_COLORS[n.label] || '#848A90') : waterfallColor(n.type)); })
                .attr('stroke-opacity', 0.42).attr('stroke-width', 1).attr('stroke-dasharray', '3 4');
        }
    });


    // ---------- 标尺游标：鼠标进哪一行，就在那一行里量出"还剩多少" ----------
    const cursorLayer = chart.append('g').attr('class', 'wf-cursor').style('pointer-events', 'none').attr('opacity', 0);
    const cursorLine = cursorLayer.append('line')
        .attr('stroke-width', 1.5).attr('stroke-opacity', 0.55).attr('stroke-linecap', 'round');
    const cursorArrow = cursorLayer.append('path')
        .attr('d', 'M0,-5 L8,0 L0,5 Z')
        .attr('stroke', '#FFFFFF').attr('stroke-width', 1.6).attr('stroke-linejoin', 'round')
        .attr('paint-order', 'stroke');


    const showCursor = (d, index) => {
        const color = d.type === 'cost'
            ? (costColorByLabel(d.label) || COST_COLORS[d.label] || reportPalette('--rp-data-zero', '#848A90'))
            : waterfallColor(d.type);
        const value = d.type === 'income' ? d.end : (d.type === 'profit' || d.type === 'loss' ? d.end : d.end);
        const y = index * rowH + 15; // 与色条中心对齐（色条 y=7、高 16；rowH/2=17 会偏下 2px）
        const x0 = x(0);
        const x1 = x(value);
        cursorLine.attr('x1', x0).attr('x2', x1).attr('y1', y).attr('y2', y).attr('stroke', color);
        // 箭头只给扣减行；收入/利润行只留标尺线
        cursorArrow
            .attr('transform', 'translate(' + (x1 - 9) + ',' + y + ')')
            .attr('fill', color)
            .attr('opacity', d.type === 'cost' ? 1 : 0);

        cursorLayer.attr('opacity', 1);
    };

    // 整行都是触发区：左标签、条形、右侧金额、行内空白，鼠标进这一行就出提示
    rows.append('rect')
        .attr('class', 'wf-row-hit')
        .attr('x', -margin.left)
        .attr('y', 0)
        .attr('width', width)
        .attr('height', rowH)
        .attr('fill', 'transparent')
        .style('cursor', 'pointer')
        .on('mouseenter', function (event, d) {
            const index = data.indexOf(d);
            tip.innerHTML = describe(d, index).join('<br>');
            tip.style.opacity = '1';
            const row = d3.select(this.parentNode);
            row.select('.wf-row-band').attr('opacity', 0.09);
            showCursor(d, index);
            row.select('.wf-row-accent').attr('opacity', 1);
            row.selectAll('text').attr('word-spacing', null);
            // 其它行压暗，突出当前行
            rows.filter(function () { return this !== row.node(); })
                .select('.wf-bar').attr('fill-opacity', 0.45);
            rows.filter(function () { return this !== row.node(); })
                .selectAll('text').attr('fill-opacity', 0.45);
        })
        .on('mousemove', function (event) {
            const pad = 14;
            const rect = tip.getBoundingClientRect();
            let left = event.clientX + pad;
            let top = event.clientY + pad;
            if (left + rect.width > window.innerWidth - 8) left = event.clientX - rect.width - pad;
            if (top + rect.height > window.innerHeight - 8) top = event.clientY - rect.height - pad;
            tip.style.left = left + 'px';
            tip.style.top = top + 'px';
        })
        .on('mouseleave', function () {
            tip.style.opacity = '0';
            d3.select(this.parentNode).select('.wf-row-band').attr('opacity', 0);
            cursorLayer.attr('opacity', 0);
            d3.select(this.parentNode).select('.wf-row-accent').attr('opacity', 0);
            rows.select('.wf-bar').attr('fill-opacity', null);
            rows.selectAll('text').attr('fill-opacity', null);
        });
}



// 明细行按类别上色（与主图同一套色）
function detailColor(label) {
    const name = String(label || '');
    if (name.startsWith('商品')) return '#CF6A12';
    if (name.startsWith('赠品')) return '#E8A33D';
    if (name.startsWith('广告')) return '#8B5CF6';
    if (name.startsWith('每单支出')) return '#0E9AA7';
    if (name.startsWith('部分订单')) return '#14B8A6';
    if (name.startsWith('固定支出')) return '#64748B';
    return null;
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

    // 悬停底带 + 左侧竖条：明细页原来只有浮层，没有主图那套“移入整行亮起”的反馈
    rows.insert('rect', ':first-child')
        .attr('class', 'wf-row-band')
        .attr('x', -margin.left + 6)
        .attr('y', 1)
        .attr('width', width - 12)
        .attr('height', rowH - 2)
        .attr('rx', 0)
        .attr('fill', (d) => detailColor(d.label) || waterfallColor(d.type))
        .attr('opacity', 0);
    rows.insert('rect', ':nth-child(2)')
        .attr('class', 'wf-row-accent')
        .attr('x', -margin.left + 3)
        .attr('y', 6)
        .attr('width', 2)
        .attr('height', rowH - 12)
        .attr('rx', 0)
        .attr('fill', (d) => detailColor(d.label) || waterfallColor(d.type))
        .attr('opacity', 0);

    rows.append('rect')
        .attr('class', 'wf-bar')
        .attr('x', (d) => x(Math.min(d.start, d.end)))
        .attr('y', 7)
        .attr('width', (d) => Math.max(1, Math.abs(x(d.end) - x(d.start))))
        .attr('height', 16)
        .attr('rx', 3)
        .attr('fill', (d) => detailColor(d.label) || waterfallColor(d.type));
    rows.append('text')
        .attr('x', -margin.left + 14).attr('y', 19).attr('text-anchor', 'start')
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

    // 明细悬停：浮层 + 整行高亮 + 标尺（与主图同一套移入反馈）
    const detailIncome = data[0] && data[0].type === 'income' ? data[0].end : Math.max(...data.map((d) => Math.max(d.start, d.end)));
    const detailTip = wfTooltip();

    const cursorLayer = chart.append('g').attr('class', 'wf-cursor').style('pointer-events', 'none').attr('opacity', 0);
    const cursorLine = cursorLayer.append('line').attr('stroke-width', 1.5).attr('stroke-opacity', 0.55).attr('stroke-linecap', 'round');
    const cursorArrow = cursorLayer.append('path')
        .attr('d', 'M0,-5 L8,0 L0,5 Z')
        .attr('stroke', '#FFFFFF').attr('stroke-width', 1.6).attr('stroke-linejoin', 'round')
        .attr('paint-order', 'stroke');

    const showCursor = (d, index) => {
        const color = detailColor(d.label) || waterfallColor(d.type);
        const y = index * rowH + 15; // 与色条中心对齐（色条 y=7、高 16；rowH/2=17 会偏下 2px）
        const x1 = x(d.end);
        cursorLine.attr('x1', x(0)).attr('x2', x1).attr('y1', y).attr('y2', y).attr('stroke', color);
        // 与主图一致：箭头只给扣减行，收入/利润行只留标尺线
        cursorArrow.attr('transform', 'translate(' + (x1 - 9) + ',' + y + ')')
            .attr('fill', color)
            .attr('opacity', d.type === 'cost' ? 1 : 0);
        cursorLayer.attr('opacity', 1);
    };

    // 整行触发：左标签、条、右侧金额、行内空白都算
    rows.append('rect')
        .attr('class', 'wf-row-hit')
        .attr('x', -margin.left)
        .attr('y', 0)
        .attr('width', width)
        .attr('height', rowH)
        .attr('fill', 'transparent')
        .style('cursor', 'pointer')
        .on('mouseenter', function (event, d) {
            const index = data.indexOf(d);
            const amount = Math.abs(d.end - d.start);
            const lines = [];
            if (d.type === 'income') {
                lines.push('<b>收入</b>　' + wfMoney(d.end));
            } else if (d.type === 'profit' || d.type === 'loss') {
                lines.push('<b>' + (d.type === 'loss' ? '亏损' : '利润') + '</b>　' + wfSigned(d.end));
                lines.push('利润率（占收入）　' + wfPct(detailIncome ? d.end / detailIncome : 0));
            } else {
                lines.push('<b>' + d.label + '</b>　−' + wfMoney(amount));
                lines.push('占收入 ' + wfPct(detailIncome ? amount / detailIncome : 0));
                lines.push('扣完还剩 <b>' + wfSigned(d.end) + '</b>');
                // 第一笔支出的上一行是收入，没有「剩余」，占比已由上一行「占收入」给出
                if (d.start > 0 && index > 1) lines.push('吃掉上一行剩余的 ' + wfPct(amount / d.start));
            }
            detailTip.innerHTML = lines.join('<br>');
            detailTip.style.opacity = '1';
            const row = d3.select(this.parentNode);
            row.select('.wf-row-band').attr('opacity', 0.09);
            row.select('.wf-row-accent').attr('opacity', 1);
            showCursor(d, index);
            rows.filter(function () { return this !== row.node(); })
                .selectAll('rect.wf-bar, text').attr('opacity', 0.45);
        })
        .on('mousemove', function (event) {
            const rect = detailTip.getBoundingClientRect();
            let left = event.clientX + 14;
            let top = event.clientY + 14;
            if (left + rect.width > window.innerWidth - 8) left = event.clientX - rect.width - 14;
            if (top + rect.height > window.innerHeight - 8) top = event.clientY - rect.height - 14;
            detailTip.style.left = left + 'px';
            detailTip.style.top = top + 'px';
        })
        .on('mouseleave', function () {
            detailTip.style.opacity = '0';
            const row = d3.select(this.parentNode);
            row.select('.wf-row-band').attr('opacity', 0);
            row.select('.wf-row-accent').attr('opacity', 0);
            cursorLayer.attr('opacity', 0);
            rows.selectAll('rect.wf-bar, text').attr('opacity', null);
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
