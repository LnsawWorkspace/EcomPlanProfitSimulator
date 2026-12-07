/**
 * 二维热力图 · D3 渲染器（ROI×售价 / ROI×单量 / 售价×单量 共用）
 *
 * 设计要点：
 *   - 颜色以 0 为分界：亏损偏红、盈利偏绿，中间接近白，一眼看出保本边界；
 *   - 格子之间留 0.5px 白缝，避免整片糊在一起；
 *   - 右侧色标条标出负值 / 0 / 正值，鼠标悬停显示该格的四项数据；
 *   - 方案当前参数用十字准星标出。
 */

const d3 = window.d3;

const INK = '#1D1D1F';
const INK3 = '#86868B';
const NEG = '#C0392B';
const MID = '#F4F5F7';
const POS = '#1F7A4D';

const MONEY_TICKS = 5;

// 离散色板（方案 6）：低 → 高，共 9 档，每个格子只取其中一种，不做渐变
const PALETTE = ['#2E1A47', '#3F3C86', '#3F7FC4', '#2FA7B8', '#4FAF7E', '#9DB54A', '#E0A63A', '#C55429', '#7A1E12'];
const OUT_OF_RANGE = '#C2C4CA';

function fmtMoney(v) {
    const abs = Math.abs(v);
    if (abs >= 10000) {
        const wan = Number((abs / 10000).toFixed(1));
        return (v < 0 ? '-' : '') + wan + '万';
    }
    return (v < 0 ? '-' : '') + Math.round(abs).toLocaleString('zh-CN');
}

function fmtMoneyFull(v) {
    return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPercent(v) {
    return (v * 100).toFixed(2) + '%';
}

/**
 * 渲染热力图
 * @param {HTMLElement} container 容器
 * @param {Object} model { xLabel, yLabel, xs, ys, cells, currentMark, xDecimals, yDecimals }
 *        cells: [{ x, y, profit, profitRate, costProfitRate }]
 */
export function renderHeatmap(container, model) {
    if (!container || !model || !model.xs.length || !model.ys.length) return;

    const mode = model.mode === 'contour' ? 'contour' : 'blocks';
    const xDecimals = Number.isFinite(model.xDecimals) ? model.xDecimals : 1;
    const yDecimals = Number.isFinite(model.yDecimals) ? model.yDecimals : 2;

    container.innerHTML = '';
    container.style.position = 'relative';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';

    const wrap = document.createElement('div');
    wrap.className = 'rg-svg-wrap';
    container.appendChild(wrap);

    const draw = () => {
        wrap.innerHTML = '';
        const width = Math.max(640, wrap.clientWidth || container.clientWidth || 900);
        const height = Math.max(320, wrap.clientHeight || 520);
        const margin = { top: 24, right: 92, bottom: 48, left: 76 };
        const innerW = width - margin.left - margin.right;
        const innerH = height - margin.top - margin.bottom;

        const xs = model.xs;
        const ys = model.ys;
        const cw = innerW / xs.length;
        const ch = innerH / ys.length;

        const cellMap = new Map();
        let minProfit = Infinity;
        let maxProfit = -Infinity;
        model.cells.forEach((c) => {
            cellMap.set(c.x + '|' + c.y, c);
            if (Number.isFinite(c.profit)) {
                minProfit = Math.min(minProfit, c.profit);
                maxProfit = Math.max(maxProfit, c.profit);
            }
        });
        if (!Number.isFinite(minProfit) || !Number.isFinite(maxProfit)) { minProfit = 0; maxProfit = 1; }
        if (minProfit === maxProfit) { minProfit -= 1; maxProfit += 1; }

        // 全部格子按利润均分成 9 档，每档一种固定颜色
        const color = d3.scaleQuantize().domain([minProfit, maxProfit]).range(PALETTE);
        const bounds = color.thresholds();
        const filter = model.filter && Number.isFinite(model.filter.min) && Number.isFinite(model.filter.max)
            ? model.filter
            : null;
        const inFilter = (v) => !filter || (v >= filter.min && v <= filter.max);

        const xIndex = new Map(xs.map((v, i) => [v, i]));
        const yIndex = new Map(ys.map((v, i) => [v, i]));

        const svg = d3.select(wrap).append('svg')
            .attr('width', width).attr('height', height)
            .attr('viewBox', `0 0 ${width} ${height}`)
            .style('display', 'block');

        const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

        if (mode === 'contour') {
            drawContours();
        } else {
            cellMap.forEach((cell) => {
                const i = xIndex.get(cell.x);
                const j = yIndex.get(cell.y);
                if (i === undefined || j === undefined) return;
                g.append('rect')
                    .attr('x', i * cw).attr('y', innerH - (j + 1) * ch)
                    .attr('width', Math.max(1, cw - 0.5)).attr('height', Math.max(1, ch - 0.5))
                    .attr('fill', inFilter(cell.profit) ? color(cell.profit) : OUT_OF_RANGE);
            });
        }

        // 等高线：先把利润网格做双线性上采样，再用 d3.contours 取等值带，线条更平滑
        function drawContours() {
            const gw = xs.length;
            const gh = ys.length;
            if (gw < 2 || gh < 2) return;

            const UP = 6;
            const raw = new Array(gw * gh);
            for (let j = 0; j < gh; j++) {
                for (let i = 0; i < gw; i++) {
                    const cell = cellMap.get(xs[i] + '|' + ys[j]);
                    raw[(gh - 1 - j) * gw + i] = cell ? cell.profit : minProfit;
                }
            }

            // 双线性上采样
            const w = (gw - 1) * UP + 1;
            const h = (gh - 1) * UP + 1;
            const up = new Array(w * h);
            for (let y = 0; y < h; y++) {
                const gy = y / UP;
                const y0 = Math.min(gh - 1, Math.floor(gy));
                const y1 = Math.min(gh - 1, y0 + 1);
                const fy = gy - y0;
                for (let x = 0; x < w; x++) {
                    const gx = x / UP;
                    const x0 = Math.min(gw - 1, Math.floor(gx));
                    const x1 = Math.min(gw - 1, x0 + 1);
                    const fx = gx - x0;
                    const v00 = raw[y0 * gw + x0];
                    const v10 = raw[y0 * gw + x1];
                    const v01 = raw[y1 * gw + x0];
                    const v11 = raw[y1 * gw + x1];
                    up[y * w + x] = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
                }
            }

            g.append('rect')
                .attr('x', 0).attr('y', 0)
                .attr('width', innerW).attr('height', innerH)
                .attr('fill', PALETTE[0]);

            const levels = color.thresholds();
            const shapes = d3.contours().size([w, h]).thresholds(levels)(up);
            const path = d3.geoPath(d3.geoIdentity().scale(1));
            const scaleX = innerW / (w - 1);
            const scaleY = innerH / (h - 1);

            const bandFill = (value) => {
                let idx = levels.findIndex((t) => value <= t);
                if (idx < 0) idx = PALETTE.length - 1;
                return PALETTE[idx];
            };

            shapes.forEach((shape) => {
                g.append('path')
                    .attr('d', path(shape))
                    .attr('transform', `scale(${scaleX}, ${scaleY})`)
                    .attr('fill', bandFill(shape.value))
                    .attr('fill-opacity', 0.95)
                    .attr('stroke', 'rgba(255,255,255,.55)')
                    .attr('stroke-width', 0.6)
                    .attr('vector-effect', 'non-scaling-stroke');
            });

            if (filter) {
                cellMap.forEach((cell) => {
                    if (inFilter(cell.profit)) return;
                    const i = xIndex.get(cell.x);
                    const j = yIndex.get(cell.y);
                    if (i === undefined || j === undefined) return;
                    g.append('rect')
                        .attr('x', i * cw).attr('y', innerH - (j + 1) * ch)
                        .attr('width', Math.max(1, cw - 0.5)).attr('height', Math.max(1, ch - 0.5))
                        .attr('fill', OUT_OF_RANGE)
                        .attr('fill-opacity', 0.82);
                });
            }

            // 等值线描边
            shapes.forEach((shape) => {
                g.append('path')
                    .attr('d', path(shape))
                    .attr('transform', `scale(${scaleX}, ${scaleY})`)
                    .attr('fill', 'none')
                    .attr('stroke', 'rgba(29,29,31,.18)')
                    .attr('stroke-width', 0.8)
                    .attr('vector-effect', 'non-scaling-stroke');
            });
        }

        // X 轴刻度（抽稀）
        const xEvery = Math.max(1, Math.ceil(xs.length / 10));
        xs.forEach((v, i) => {
            if (i % xEvery !== 0 && i !== xs.length - 1) return;
            g.append('text')
                .attr('x', i * cw + cw / 2).attr('y', innerH + 18)
                .attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', INK3)
                .attr('font-variant-numeric', 'tabular-nums')
                .text(Number(v).toFixed(xDecimals));
        });
        g.append('text')
            .attr('x', innerW / 2).attr('y', innerH + 38)
            .attr('text-anchor', 'middle').attr('font-size', 11).attr('fill', INK3)
            .text(model.xLabel);

        // Y 轴刻度（抽稀）
        const yEvery = Math.max(1, Math.ceil(ys.length / 8));
        ys.forEach((v, j) => {
            if (j % yEvery !== 0 && j !== ys.length - 1) return;
            g.append('text')
                .attr('x', -10).attr('y', innerH - (j + 0.5) * ch + 4)
                .attr('text-anchor', 'end').attr('font-size', 11).attr('fill', INK3)
                .attr('font-variant-numeric', 'tabular-nums')
                .text(Number(v).toFixed(yDecimals));
        });
        g.append('text')
            .attr('x', -10).attr('y', -8).attr('text-anchor', 'end')
            .attr('font-size', 11).attr('fill', INK3)
            .text(model.yLabel);

        // 色标：9 个离散色块，自下而上从最低利润到最高利润
        const barX = innerW + 22;
        const barW = 12;
        const bandH = innerH / PALETTE.length;
        PALETTE.forEach((colorValue, k) => {
            g.append('rect')
                .attr('x', barX).attr('y', innerH - (k + 1) * bandH)
                .attr('width', barW).attr('height', Math.max(1, bandH - 1))
                .attr('rx', 2).attr('fill', colorValue);
        });
        // 档位分界线标注
        [minProfit].concat(bounds).concat([maxProfit]).forEach((v, k) => {
            const y = innerH - (k / PALETTE.length) * innerH;
            g.append('text')
                .attr('x', barX + barW + 8).attr('y', y + 4)
                .attr('font-size', 10).attr('fill', INK3)
                .attr('font-variant-numeric', 'tabular-nums')
                .text(fmtMoney(v));
        });
        if (filter) {
            g.append('rect')
                .attr('x', barX).attr('y', innerH + 6).attr('width', barW).attr('height', 8)
                .attr('rx', 2).attr('fill', OUT_OF_RANGE);
            g.append('text')
                .attr('x', barX + barW + 8).attr('y', innerH + 14)
                .attr('font-size', 10).attr('fill', INK3).text('区间外');
        }


        // 方案当前位置十字准星
        if (model.currentMark) {
            const nearestIndex = (arr, value) => {
                let best = -1;
                let bestDiff = Infinity;
                arr.forEach((v, i) => {
                    const diff = Math.abs(Number(v) - value);
                    if (diff < bestDiff) { bestDiff = diff; best = i; }
                });
                const tolerance = Math.max(1e-6, Math.abs(value) * 0.03) + 0.0001;
                return bestDiff <= tolerance ? best : -1;
            };
            const ci = nearestIndex(xs, model.currentMark.x);
            const cj = nearestIndex(ys, model.currentMark.y);
            if (ci >= 0 && cj >= 0) {
                const cx = ci * cw + cw / 2;
                const cy = innerH - (cj + 0.5) * ch;
                g.append('circle')
                    .attr('cx', cx).attr('cy', cy).attr('r', Math.max(5, Math.min(cw, ch) * 0.45))
                    .attr('fill', 'none').attr('stroke', '#FFFFFF').attr('stroke-width', 2);
                g.append('circle')
                    .attr('cx', cx).attr('cy', cy).attr('r', Math.max(4, Math.min(cw, ch) * 0.36))
                    .attr('fill', 'none').attr('stroke', INK).attr('stroke-width', 1.5);
                g.append('text')
                    .attr('x', cx + 10).attr('y', cy - 8)
                    .attr('font-size', 11).attr('fill', INK).attr('font-weight', 600)
                    .text(model.currentMark.label || '当前方案');
            }
        }

        // 悬停
        const tip = document.createElement('div');
        tip.style.cssText = 'position:absolute;pointer-events:none;opacity:0;transition:opacity .12s ease-out;' +
            'background:#fff;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);padding:10px 12px;' +
            'font-size:12px;line-height:1.6;color:' + INK + ';z-index:5;white-space:nowrap;';
        wrap.appendChild(tip);
        const hover = g.append('rect')
            .attr('fill', 'none').attr('stroke', INK).attr('stroke-width', 1.5)
            .style('display', 'none');

        g.append('rect')
            .attr('x', 0).attr('y', 0).attr('width', innerW).attr('height', innerH)
            .attr('fill', 'transparent')
            .on('mousemove', function (event) {
                const [mx, my] = d3.pointer(event, this);
                const i = Math.min(xs.length - 1, Math.max(0, Math.floor(mx / cw)));
                const j = Math.min(ys.length - 1, Math.max(0, Math.floor((innerH - my) / ch)));
                const cell = cellMap.get(xs[i] + '|' + ys[j]);
                if (!cell) { tip.style.opacity = '0'; hover.style('display', 'none'); return; }

                hover.attr('x', i * cw).attr('y', innerH - (j + 1) * ch)
                    .attr('width', Math.max(1, cw)).attr('height', Math.max(1, ch))
                    .style('display', null);

                const rows = [
                    '<div style="color:' + INK3 + '">' + model.xLabel + ' ' + Number(cell.x).toFixed(xDecimals)
                        + ' · ' + model.yLabel + ' ' + Number(cell.y).toFixed(yDecimals) + '</div>',
                    '<div>利润 ' + fmtMoneyFull(cell.profit) + '</div>',
                ];
                if (Number.isFinite(cell.profitRate)) rows.push('<div>利润率 ' + fmtPercent(cell.profitRate) + '</div>');
                if (Number.isFinite(cell.costProfitRate)) rows.push('<div>成本利润率 ' + fmtPercent(cell.costProfitRate) + '</div>');
                tip.innerHTML = rows.join('');
                tip.style.opacity = '1';
                const left = margin.left + i * cw + cw + 12;
                const top = margin.top + innerH - (j + 1) * ch;
                tip.style.left = Math.min(left, width - 210) + 'px';
                tip.style.top = Math.max(8, top) + 'px';
            })
            .on('mouseleave', () => {
                hover.style('display', 'none');
                tip.style.opacity = '0';
            })
            .on('click', function (event) {
                if (typeof model.onPick !== 'function') return;
                const [mx, my] = d3.pointer(event, this);
                const i = Math.min(xs.length - 1, Math.max(0, Math.floor(mx / cw)));
                const j = Math.min(ys.length - 1, Math.max(0, Math.floor((innerH - my) / ch)));
                const cell = cellMap.get(xs[i] + '|' + ys[j]);
                if (cell) model.onPick(cell.profit);
            })
            .style('cursor', typeof model.onPick === 'function' ? 'crosshair' : null);
    };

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
}

/** 从结果数组抽出 x / y / cells（供发布 __ecomplan.graph 用） */
export function buildHeatmapGraph(results, opts) {
    const xs = [...new Set(results.map(opts.xOf))].sort((a, b) => a - b);
    const ys = [...new Set(results.map(opts.yOf))].sort((a, b) => a - b);
    const cells = results.map((item) => [
        opts.xOf(item),
        opts.yOf(item),
        Math.round(item.modelReportExt.利润.toNumber()),
    ]);
    return {
        type: 'heatmap',
        x: xs,
        y: ys,
        cells,
    };
}

export const HEATMAP_MONEY_TICKS = MONEY_TICKS;
