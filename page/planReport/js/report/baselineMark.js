/**
 * 折线图「方案利润」参考标注（单量分析图 / 售价分析图共用）
 *
 * 场景：改过可调参数（单量图改售价 / 售价图改单量）重新生成后，
 *   在新曲线上找利润最接近「原方案利润」的点，标出位置：
 *     水平虚线（原方案利润）+ 圆点 + 落到 X 轴的竖虚线 + 文案「售价 XXX · 单量 XXX · 利润 XXX」。
 *
 * 两条独立规则：
 *   1) 水平虚线：原利润落在纵轴显示范围内才画；超出范围时不画，改成一句提示；
 *   2) 竖虚线 / 圆点 / 标签：只有原利润确实落在当前曲线的利润区间内（区间里存在对应的点）才画，
 *      够不到（整条曲线都低于或都高于原利润）就全部不画。
 *
 * 具体文案由调用方通过 labelPoint 决定，因为两个图的「售价 / 单量」谁在 X 轴是相反的。
 */
export const BASE_COLOR = '#B26A00';

export function fmtMoneyFull(v) {
    return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 售价 / 单量这类不带货币符号的数字：去掉无意义的尾零 */
export function fmtPlain(v) {
    return Number.isFinite(v) ? String(Number(v)) : '—';
}

/** 单量：整数 + 千分位（如 1,000） */
export function fmtInteger(v) {
    return Number.isFinite(v) ? Math.round(v).toLocaleString('zh-CN') : '—';
}

/** 标注文案统一格式：售价 XXX · 单量 XXX · 利润 XXX */
export function markText(price, quantity, profit) {
    return '售价 ' + fmtPlain(price) + ' · 单量 ' + fmtInteger(quantity) + ' · 利润 ' + fmtMoneyFull(profit);
}

/** 曲线上利润最接近 baseProfit 的点 */
export function nearestByProfit(points, baseProfit) {
    let best = points[0];
    for (const p of points) {
        if (Math.abs(p.profit - baseProfit) < Math.abs(best.profit - baseProfit)) best = p;
    }
    return best;
}

/**
 * @param {Object} ctx
 * @param {d3.Selection} ctx.g 绘图区 <g>
 * @param {Function} ctx.sx / ctx.sy 坐标比例尺
 * @param {Array} ctx.points 曲线采样点（含 x / profit）
 * @param {number} ctx.innerW / ctx.innerH 绘图区宽高
 * @param {number} ctx.baseProfit 原方案利润
 * @param {(point:Object)=>string} ctx.labelPoint 该点的文案（含售价 / 单量 / 利润）
 */
export function drawBaselineMark({ g, sx, sy, points, innerW, innerH, baseProfit, labelPoint }) {
    const profits = points.map((p) => p.profit);
    const minProfit = Math.min(...profits);
    const maxProfit = Math.max(...profits);
    const inData = baseProfit >= minProfit && baseProfit <= maxProfit;
    const y = sy(baseProfit);
    const inAxis = y >= 0 && y <= innerH;

    if (inAxis) {
        // 水平辅助虚线：原方案利润（不加文字，靠竖线标签说明是哪个点）
        g.append('line')
            .attr('x1', 0).attr('x2', innerW).attr('y1', y).attr('y2', y)
            .attr('stroke', BASE_COLOR).attr('stroke-width', 1)
            .attr('stroke-dasharray', '6 4').attr('opacity', 0.7);
    } else {
        // 原利润在纵轴显示范围之外：不画线，改成提示
        const above = baseProfit > maxProfit;
        g.append('text')
            .attr('x', 0).attr('y', -10)
            .attr('font-size', 11).attr('fill', BASE_COLOR).attr('font-weight', 600)
            .text('方案利润 ' + fmtMoneyFull(baseProfit) + ' ' + (above ? '高于' : '低于')
                + '当前图表' + (above ? '最高' : '最低') + '利润 ' + fmtMoneyFull(above ? maxProfit : minProfit));
    }

    // 区间里没有能对上原利润的点：不画竖虚线、圆点和标签
    if (!inData) return;

    const nearest = nearestByProfit(points, baseProfit);
    const x = sx(nearest.x);
    const py = sy(nearest.profit);

    // 最近点落到 X 轴的竖虚线
    g.append('line')
        .attr('x1', x).attr('x2', x).attr('y1', py).attr('y2', innerH)
        .attr('stroke', BASE_COLOR).attr('stroke-width', 1.2)
        .attr('stroke-dasharray', '4 3').attr('opacity', 0.8);

    // 最近点
    g.append('circle')
        .attr('cx', x).attr('cy', py).attr('r', 4.5)
        .attr('fill', '#fff').attr('stroke', BASE_COLOR).attr('stroke-width', 2);

    // 标签：放点左上方（曲线右高左低，左上留白最多）；
    // 贴近左边界、或离峰值点太近（会和峰值标签打架）时，改放点下方
    const peak = points.reduce((a, b) => (b.profit > a.profit ? b : a), points[0]);
    const nearPeak = Math.abs(sx(peak.x) - x) < 230;
    const placeLeft = x > 150;
    const labelBelow = !placeLeft || nearPeak;
    g.append('text')
        .attr('x', placeLeft ? x - 9 : x + 9)
        .attr('y', labelBelow ? py + 20 : py - 12)
        .attr('text-anchor', placeLeft ? 'end' : 'start')
        .attr('font-size', 11).attr('fill', BASE_COLOR).attr('font-weight', 600)
        .text(labelPoint(nearest));
}
