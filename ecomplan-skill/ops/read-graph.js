// 读取当前敏感性分析图页（6 张图通用）：拿完整序列、扫描区间、算好的关键点。只读。
// 用法：在任一 planReport*Graph.html 页用 browser_evaluate 执行本文件全部内容。
// 兼容：新版热力图各自独立容器 id；旧版 3 张热力图共用 saleAndVolume-graph-container（两个都认）。
async () => {
  const file = (location.pathname.match(/([^/]+)\.html$/) || [])[1] || '';

  const PAGES = {
    planReportRoiGraph: { name: 'ROI 曲线', type: 'line', containers: ['roi-graph-container'] },
    planReportSaleGraph: { name: '售价曲线', type: 'line', containers: ['sale-graph-container'] },
    planReportVolumeGraph: { name: '单量曲线', type: 'line', containers: ['volume-graph-container'] },
    planReportSaleVolumeGraph: { name: '售价×单量 热力图', type: 'heatmap', containers: ['saleVolume-graph-container', 'saleAndVolume-graph-container'] },
    planReportRoiSaleGraph: { name: 'ROI×售价 热力图', type: 'heatmap', containers: ['roiSale-graph-container', 'saleAndVolume-graph-container'] },
    planReportRoiVolumeGraph: { name: 'ROI×单量 热力图', type: 'heatmap', containers: ['roiVolume-graph-container', 'saleAndVolume-graph-container'] },
  };
  const page = PAGES[file];
  if (!page) return { error: '不是敏感性分析图页：' + file, known: Object.keys(PAGES) };

  const containerEl = () => page.containers.map((id) => document.getElementById(id)).find(Boolean) || null;
  const instance = () => {
    const el = containerEl();
    return (window.echarts && el) ? window.echarts.getInstanceByDom(el) : null;
  };
  const isLoading = (opt) => (opt?.graphic || []).some((g) => JSON.stringify(g).includes('loading-rect'));
  const ready = (opt) => {
    if (!opt || isLoading(opt)) return false;
    const xLen = opt.xAxis?.[0]?.data?.length || 0;
    const sLen = opt.series?.[0]?.data?.length || 0;
    if (xLen === 0 || sLen < 2) return false;
    if (page.type === 'heatmap' && opt.visualMap?.[0]?.min == null) return false;
    return true;
  };

  const started = Date.now();
  let opt = instance()?.getOption();
  while (!ready(opt) && Date.now() - started < 90000) {
    await new Promise((r) => setTimeout(r, 300));
    opt = instance()?.getOption();
  }
  if (!ready(opt)) {
    return { page: page.name, file, ready: false, waitedMs: Date.now() - started, hint: '还没算完：稍后重跑；或页面有校验 toast 拒绝了参数' };
  }

  // 扫描区间输入框：动态收集（各页固定变量不同，写死容易漏）
  const inputs = {};
  [...document.querySelectorAll('input')].forEach((el) => {
    if (!el.id) return;
    if (/^(roi-graph-|sale-graph-|volume-graph-|min-profit|max-profit)/.test(el.id)) inputs[el.id] = el.value;
  });

  const xs = (opt.xAxis?.[0]?.data || []).map(Number);
  const series = (opt.series || []).map((s) => ({ name: s.name, yAxisIndex: s.yAxisIndex, data: (s.data || []).map((v) => (Array.isArray(v) ? v : Number(v))) }));

  if (page.type === 'heatmap') {
    const cells = (series[0]?.data || []).map((d) => (Array.isArray(d) && d.length >= 3 ? { x: Number(d[0]), y: Number(d[1]), profit: Number(d[2]) } : null)).filter(Boolean);
    const positive = cells.filter((c) => c.profit > 0);
    const best = cells.reduce((a, b) => (b.profit > a.profit ? b : a), cells[0] || null);
    return {
      page: page.name, file, ready: true, type: 'heatmap', inputs,
      cells: { total: cells.length, positive: positive.length, sample: cells.slice(0, 3) },
      analysis: {
        profitMax: best,
        positiveRange: positive.length ? { x: [Math.min(...positive.map((c) => c.x)), Math.max(...positive.map((c) => c.x))], y: [Math.min(...positive.map((c) => c.y)), Math.max(...positive.map((c) => c.y))] } : null,
        hint: positive.length ? null : '全区间都不盈利',
      },
    };
  }

  const pick = (name) => series.find((s) => s.name === name);
  const profit = pick('利润');
  const profitData = (profit?.data || []).map(Number);
  const interpolate = (a, b, va, vb) => a + ((0 - va) / (vb - va)) * (b - a);

  const zeroCross = [];
  for (let i = 1; i < profitData.length; i++) {
    if ((profitData[i - 1] < 0 && profitData[i] >= 0) || (profitData[i - 1] >= 0 && profitData[i] < 0)) {
      zeroCross.push(Number(interpolate(xs[i - 1], xs[i], profitData[i - 1], profitData[i]).toFixed(4)));
    }
  }

  let growthMax = null;
  const growth = pick('利润增长率');
  if (growth) {
    let gi = -1; let gv = -Infinity;
    growth.data.forEach((v, i) => { const n = Number(v); if (n > gv) { gv = n; gi = i; } });
    if (gi >= 0) growthMax = { at: xs[gi], growthRate: gv, gapToBreakEven: zeroCross.length ? Number((xs[gi] - zeroCross[0]).toFixed(4)) : null };
  }

  const adSeries = series.find((s) => s.name && s.name.indexOf('广告') === 0);
  const adCross = [];
  if (adSeries) {
    const ad = adSeries.data.map(Number);
    for (let i = 1; i < Math.min(profitData.length, ad.length); i++) {
      const d0 = profitData[i - 1] - ad[i - 1];
      const d1 = profitData[i] - ad[i];
      if ((d0 < 0 && d1 >= 0) || (d0 >= 0 && d1 < 0)) adCross.push(Number(interpolate(xs[i - 1], xs[i], d0, d1).toFixed(4)));
    }
  }

  const zeroValue = (name) => {
    const s = pick(name);
    if (!s || !zeroCross.length) return null;
    const idx = xs.findIndex((x) => x >= zeroCross[0]);
    return idx >= 0 ? Number(s.data[idx]) : null;
  };

  return {
    page: page.name, file, ready: true, type: 'line', inputs,
    x: xs,
    series: series.map((s) => ({ name: s.name, yAxisIndex: s.yAxisIndex, len: s.data.length, data: s.data.map(Number) })),
    analysis: {
      zeroCross,
      profitMax: profitData.length ? { at: xs[profitData.indexOf(Math.max(...profitData))], profit: Math.max(...profitData) } : null,
      growthMax,
      adCostCross: adCross,
      atBreakEven: { 利润率: zeroValue('利润率'), 成本利润率: zeroValue('成本利润率'), 推广回报率: zeroValue('推广回报率') },
      hint: {
        growthMax: '增长率最高点≈保本点（分母效应），步进越小越准；能直接算过零点就不要用近似。',
        adCostCross: adCross.length ? '交点=利润与广告费相等；越靠左越早实现"赚的>给平台的"' : '区间内无交点：扩大 ROI 上限再扫，或该品毛利太薄',
        rateTarget: '要按"成本利润率≥X%"调优，用返回的 成本利润率 序列插值找刻度，不要手算',
      },
    },
  };
}
