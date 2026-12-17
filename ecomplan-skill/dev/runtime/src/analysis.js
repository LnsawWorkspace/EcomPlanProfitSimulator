// Pure helpers. No DOM, no timers, no side effects.

function __round4(n) {
  return Number(Number(n).toFixed(4));
}

function __interpolateZero(x0, x1, y0, y1) {
  if (y1 === y0) return x0;
  return x0 + ((0 - y0) / (y1 - y0)) * (x1 - x0);
}

function __zeroCrossings(xs, ys) {
  const out = [];
  for (let i = 1; i < Math.min(xs.length, ys.length); i++) {
    const a = ys[i - 1];
    const b = ys[i];
    if ((a < 0 && b >= 0) || (a >= 0 && b < 0)) {
      out.push(__round4(__interpolateZero(xs[i - 1], xs[i], a, b)));
    }
  }
  return out;
}

function __analyzeLine(graph) {
  const xs = (graph.x || []).map(Number);
  const series = (graph.series || []).map((s) => ({
    name: s.name,
    data: (s.data || []).map(Number),
  }));
  const pick = (name) => series.find((s) => s.name === name) || null;
  const profit = pick('利润');
  if (!profit || profit.data.length < 2) {
    return { error: 'NO_PROFIT_SERIES', message: '图中没有可用的「利润」序列' };
  }
  const y = profit.data;

  const zeroCross = __zeroCrossings(xs, y);
  const ranges = [];
  let start = null;
  if (y[0] >= 0) start = xs[0];
  for (let i = 1; i < y.length; i++) {
    const prev = y[i - 1];
    const cur = y[i];
    if (prev < 0 && cur >= 0) {
      start = __interpolateZero(xs[i - 1], xs[i], prev, cur);
    } else if (prev >= 0 && cur < 0) {
      ranges.push([__round4(start), __round4(__interpolateZero(xs[i - 1], xs[i], prev, cur))]);
      start = null;
    }
  }
  if (start !== null) ranges.push([__round4(start), xs[xs.length - 1]]);

  let maxI = 0;
  let minI = 0;
  for (let i = 1; i < y.length; i++) {
    if (y[i] > y[maxI]) maxI = i;
    if (y[i] < y[minI]) minI = i;
  }

  let growthMax = null;
  const growth = pick('利润增长率');
  if (growth) {
    let gi = -1;
    let gv = -Infinity;
    growth.data.forEach((v, i) => {
      if (v > gv) { gv = v; gi = i; }
    });
    if (gi >= 0) {
      growthMax = {
        at: xs[gi],
        growthRate: gv,
        gapToBreakEven: zeroCross.length ? __round4(xs[gi] - zeroCross[0]) : null,
      };
    }
  }

  const adSeries = series.find((s) => s.name && s.name.indexOf('广告') === 0) || null;
  const adCostCross = [];
  if (adSeries) {
    const ad = adSeries.data;
    for (let i = 1; i < Math.min(y.length, ad.length); i++) {
      const d0 = y[i - 1] - ad[i - 1];
      const d1 = y[i] - ad[i];
      if ((d0 < 0 && d1 >= 0) || (d0 >= 0 && d1 < 0)) {
        adCostCross.push(__round4(__interpolateZero(xs[i - 1], xs[i], d0, d1)));
      }
    }
  }

  const atBreakEven = {};
  if (zeroCross.length) {
    const idx = xs.findIndex((x) => x >= zeroCross[0]);
    for (const name of ['利润率', '成本利润率', '推广回报率']) {
      const s = pick(name);
      atBreakEven[name] = s && idx >= 0 ? s.data[idx] : null;
    }
  }

  return {
    zeroCross,
    profitableRanges: ranges,
    profitMax: { at: xs[maxI], profit: y[maxI] },
    profitMin: { at: xs[minI], profit: y[minI] },
    growthMax,
    adCostCross,
    atBreakEven: Object.keys(atBreakEven).length ? atBreakEven : null,
    seriesStats: series.map((s) => ({
      name: s.name,
      length: s.data.length,
      min: Math.min(...s.data),
      max: Math.max(...s.data),
    })),
  };
}

function __analyzeHeatmap(graph) {
  const cells = (graph.cells || [])
    .filter((c) => Array.isArray(c) && c.length >= 3)
    .map((c) => ({ x: Number(c[0]), y: Number(c[1]), profit: Number(c[2]) }));
  if (!cells.length) return { error: 'EMPTY_HEATMAP', message: '热力图没有单元格' };

  let best = cells[0];
  let worst = cells[0];
  for (const c of cells) {
    if (c.profit > best.profit) best = c;
    if (c.profit < worst.profit) worst = c;
  }
  const positive = cells.filter((c) => c.profit > 0);
  const xs = [...new Set(cells.map((c) => c.x))].sort((a, b) => a - b);
  const ys = [...new Set(cells.map((c) => c.y))].sort((a, b) => a - b);

  const byY = ys.map((yy) => {
    const row = cells.filter((c) => c.y === yy);
    const ok = row.filter((c) => c.profit > 0);
    let b = row[0];
    for (const c of row) if (c.profit > b.profit) b = c;
    return { y: yy, positiveCount: ok.length, bestX: b.x, maxProfit: b.profit };
  });
  const byX = xs.map((xx) => {
    const col = cells.filter((c) => c.x === xx);
    const ok = col.filter((c) => c.profit > 0);
    let b = col[0];
    for (const c of col) if (c.profit > b.profit) b = c;
    return { x: xx, positiveCount: ok.length, bestY: b.y, maxProfit: b.profit };
  });

  return {
    total: cells.length,
    positiveCount: positive.length,
    profitMax: best,
    profitMin: worst,
    positiveRange: positive.length
      ? {
          x: [Math.min(...positive.map((c) => c.x)), Math.max(...positive.map((c) => c.x))],
          y: [Math.min(...positive.map((c) => c.y)), Math.max(...positive.map((c) => c.y))],
        }
      : null,
    axes: { x: xs, y: ys },
    byY,
    byX,
    hint: positive.length ? null : '全区间都不盈利',
  };
}
