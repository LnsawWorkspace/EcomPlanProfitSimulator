// 用图页自带扫描器重算一张敏感性图（不落库，只影响本次图）。
// 用法：在对应的 planReport*Graph.html 页用 browser_evaluate 执行本文件全部内容。
// 安全阀：预估点数超过 maxPoints（默认 2000）时不点按钮，直接拒绝（一个点≈两次报表计算）。
// 说明：站点对越界步长是"点击后 clamp 并 toast"，所以这里不再做点击前预检（那是死代码）；
//       点击后会把页面实际生效的输入值回读出来，若与请求不同就在返回值里告诉你。
async () => {
  const CONFIG = {
    // 要改的输入框（id 见 references/graphs.md；只写要改的，不写保持默认）
    inputs: {
      // 'roi-graph-start': 1, 'roi-graph-step': 0.1, 'roi-graph-end': 10,
    },
    maxPoints: 2000,
    timeoutMs: 90000,
  };

  const file = (location.pathname.match(/([^/]+)\.html$/) || [])[1] || '';
  const PAGES = {
    planReportRoiGraph: { name: 'ROI 曲线', type: 'line', containers: ['roi-graph-container'], buttons: ['roi-graph-generate-btn'] },
    planReportSaleGraph: { name: '售价曲线', type: 'line', containers: ['sale-graph-container'], buttons: ['sale-graph-generate-btn'] },
    planReportVolumeGraph: { name: '单量曲线', type: 'line', containers: ['volume-graph-container'], buttons: ['volume-graph-generate-btn'] },
    planReportSaleVolumeGraph: { name: '售价×单量', type: 'heatmap', containers: ['saleVolume-graph-container', 'saleAndVolume-graph-container'], buttons: ['saleVolume-graph-generate-btn', 'saleAndVolume-graph-generate-btn'] },
    planReportRoiSaleGraph: { name: 'ROI×售价', type: 'heatmap', containers: ['roiSale-graph-container', 'saleAndVolume-graph-container'], buttons: ['roiSale-graph-generate-btn', 'saleAndVolume-graph-generate-btn'] },
    planReportRoiVolumeGraph: { name: 'ROI×单量', type: 'heatmap', containers: ['roiVolume-graph-container', 'saleAndVolume-graph-container'], buttons: ['roiVolume-graph-generate-btn', 'saleAndVolume-graph-generate-btn'] },
  };
  const page = PAGES[file];
  if (!page) return { error: '不是敏感性分析图页：' + file };

  const containerEl = () => page.containers.map((id) => document.getElementById(id)).find(Boolean) || null;
  const instance = () => {
    const el = containerEl();
    return (window.echarts && el) ? window.echarts.getInstanceByDom(el) : null;
  };
  const isLoading = (opt) => (opt?.graphic || []).some((g) => JSON.stringify(g).includes('loading-rect'));
  const fingerprint = (opt) => {
    const xs = opt?.xAxis?.[0]?.data || [];
    const s0 = (opt?.series?.[0]?.data || []);
    const a = s0[0]; const b = s0[s0.length - 1];
    return xs.length ? [xs.length, xs[0], xs[xs.length - 1], a, b].join('|') : 'empty';
  };

  // 1) 计算预估点数：用「当前页面值 + CONFIG 覆盖」后的 start/step/end 推导
  const effective = (id) => {
    const el = document.getElementById(id);
    const base = el ? Number(el.value) : null;
    const want = CONFIG.inputs[id];
    if (want !== undefined && want !== null && want !== '') return Number(want);
    return Number.isFinite(base) ? base : null;
  };
  const axisCount = (prefix) => {
    const s = effective(prefix + '-start'); const st = effective(prefix + '-step'); const e = effective(prefix + '-end');
    if (s == null || st == null || e == null || !(st > 0) || !(e > s)) return null;
    return Math.floor((e - s) / st) + 1;
  };
  const axes = ['roi-graph', 'sale-graph', 'volume-graph'].filter((p) => axisCount(p) != null);
  const points = axes.length ? axes.reduce((acc, p) => acc * axisCount(p), 1) : null;
  if (points != null && points > CONFIG.maxPoints) {
    return { ok: false, refused: true, points, reason: '预估 ' + points + ' 个点，超过上限 ' + CONFIG.maxPoints + '；把步长调大或区间缩小' };
  }

  const before = fingerprint(instance()?.getOption());

  // 2) 写入输入框
  const applied = {};
  for (const [id, value] of Object.entries(CONFIG.inputs)) {
    const el = document.getElementById(id);
    if (!el) { applied[id] = 'missing'; continue; }
    el.focus(); el.value = String(value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
    applied[id] = el.value;
  }

  // 3) 点「重新生成分析图」
  const btn = page.buttons.map((id) => document.getElementById(id)).find(Boolean);
  if (!btn) return { error: '找不到「重新生成分析图」按钮：' + page.buttons.join('/'), applied };
  btn.click();

  // 4) 轮询：指纹变化 + 无 loading 才算完成
  const started = Date.now();
  let opt = instance()?.getOption();
  while (Date.now() - started < CONFIG.timeoutMs) {
    await new Promise((r) => setTimeout(r, 400));
    opt = instance()?.getOption();
    if (opt && !isLoading(opt) && fingerprint(opt) !== before) break;
  }
  const done = !!opt && !isLoading(opt) && fingerprint(opt) !== before;

  // 点击后回读：站点会 clamp 越界值，这里如实报告
  const effectiveInputs = {};
  Object.keys(CONFIG.inputs).forEach((id) => { const el = document.getElementById(id); effectiveInputs[id] = el ? el.value : null; });
  const toasts = [...document.querySelectorAll('.toast, .toast-body')].map((t) => (t.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean);

  if (!done) {
    return {
      ok: false, timeout: true, waitedMs: Date.now() - started, points, applied, effectiveInputs, toasts,
      reason: '等不到新图：可能还在算、或被站点校验拒绝（看 toasts / effectiveInputs 是否被改回）',
    };
  }

  const xs = (opt.xAxis?.[0]?.data || []).map(Number);
  const series = (opt.series || []).map((s) => ({ name: s.name, data: (s.data || []).map((v) => (Array.isArray(v) ? v : Number(v))) }));

  if (page.type === 'heatmap') {
    const cells = (series[0]?.data || []).map((d) => (Array.isArray(d) ? { x: Number(d[0]), y: Number(d[1]), profit: Number(d[2]) } : null)).filter(Boolean);
    return { ok: true, page: page.name, points, applied, effectiveInputs, toasts, waitedMs: Date.now() - started, cells: cells.length, positive: cells.filter((c) => c.profit > 0).length, data: cells };
  }

  return {
    ok: true, page: page.name, points, applied, effectiveInputs, toasts, waitedMs: Date.now() - started,
    x: xs,
    profit: (series.find((s) => s.name === '利润')?.data || []),
    series: series.map((s) => ({ name: s.name, data: s.data })),
  };
}
