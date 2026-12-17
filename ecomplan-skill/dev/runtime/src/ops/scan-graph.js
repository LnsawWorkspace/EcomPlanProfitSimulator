const OP = 'scanGraph';
const OPTIONS = (typeof options !== 'undefined' && options) || {};
const requested = OPTIONS.inputs || {};
const maxPoints = Number(OPTIONS.maxPoints) > 0 ? Number(OPTIONS.maxPoints) : 2000;
const timeoutMs = Number(OPTIONS.timeoutMs) > 0 ? Number(OPTIONS.timeoutMs) : 120000;
const FULL = OPTIONS.detail === 'full';

const api = window.__ecomplan;
if (!api) return fail(OP, 'E_NOT_SITE', '找不到 window.__ecomplan：不是 ecomplan 站点页面', { url: location.href });

const GRAPH_META = {
  planReportRoiGraph: { name: 'ROI 曲线', generateButton: 'roi-graph-generate-btn' },
  planReportSaleGraph: { name: '售价曲线', generateButton: 'sale-graph-generate-btn' },
  planReportVolumeGraph: { name: '单量曲线', generateButton: 'volume-graph-generate-btn' },
  planReportSaleVolumeGraph: { name: '售价 × 单量 热力图', generateButton: 'saleVolume-graph-generate-btn' },
  planReportRoiSaleGraph: { name: 'ROI × 售价 热力图', generateButton: 'roiSale-graph-generate-btn' },
  planReportRoiVolumeGraph: { name: 'ROI × 单量 热力图', generateButton: 'roiVolume-graph-generate-btn' },
};
const meta = GRAPH_META[api.page];
if (!meta) return fail(OP, 'E_PAGE_MISMATCH', '当前页不是 6 张敏感性分析图之一：' + api.page, { page: api.page });

const pre = await preflight(OP, api.page);
if (pre) return pre;

const before = {
  fingerprint: window.__ecomplan.graphFingerprint || null,
  publishedAt: window.__ecomplan.publishedAt || null,
};
const beforeScan = (window.__ecomplan.graph && window.__ecomplan.graph.scanInputs) || {};

for (const id of Object.keys(requested)) {
  if (!document.getElementById(id)) {
    return fail(OP, 'E_UNKNOWN_INPUT', '本页没有这个输入框：' + id, { available: Object.keys(beforeScan) });
  }
}

const effective = (id) => {
  if (Object.prototype.hasOwnProperty.call(requested, id)) return requested[id];
  const fromGraph = beforeScan[id];
  if (fromGraph !== undefined) return fromGraph;
  const el = document.getElementById(id);
  return el ? el.value : null;
};

const axisCount = (prefix) => {
  const s = Number(effective(prefix + '-start'));
  const st = Number(effective(prefix + '-step'));
  const e = Number(effective(prefix + '-end'));
  if (!Number.isFinite(s) || !Number.isFinite(st) || !Number.isFinite(e) || !(st > 0) || !(e > s)) return null;
  return Math.floor((e - s) / st) + 1;
};
const axes = ['roi-graph', 'sale-graph', 'volume-graph'].filter((p) => axisCount(p) !== null);
const points = axes.length ? axes.reduce((acc, p) => acc * axisCount(p), 1) : null;
if (points !== null && points > maxPoints) {
  return fail(OP, 'E_SCAN_TOO_LARGE', '预估 ' + points + ' 个点，超过上限 ' + maxPoints + '；把步长调大或区间缩小', { points, maxPoints });
}

const graphView = (g) => {
  const view = {
    page: api.page,
    name: meta.name,
    graphType: g.type,
    detail: FULL ? 'full' : 'summary',
    analysis: g.type === 'line' ? __analyzeLine(g) : __analyzeHeatmap(g),
  };
  if (FULL) {
    view.graph = g;
  } else {
    view.graphSummary = {
      type: g.type,
      xLength: Array.isArray(g.x) ? g.x.length : 0,
      yLength: Array.isArray(g.y) ? g.y.length : null,
      seriesNames: Array.isArray(g.series) ? g.series.map((s) => s.name) : null,
      cellCount: Array.isArray(g.cells) ? g.cells.length : null,
    };
  }
  return view;
};

const changed = Object.keys(requested).some((id) => String(requested[id]) !== String(beforeScan[id]));
if (!changed) {
  return pass(OP, {
    ...graphView(window.__ecomplan.graph),
    unchanged: true,
    points,
    fingerprint: before.fingerprint,
    scanInputs: beforeScan,
    hint: 'OPTIONS.inputs 与当前扫描框一致，没有重新点击生成。',
  });
}

for (const [id, value] of Object.entries(requested)) {
  const el = document.getElementById(id);
  el.focus();
  el.value = String(value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.blur();
}

const btn = document.getElementById(meta.generateButton);
if (!btn) return fail(OP, 'E_CONTRACT_DRIFT', '找不到生成按钮 #' + meta.generateButton, { page: api.page });
btn.click();

const started = Date.now();
let done = false;
let siteError = null;
while (Date.now() - started < timeoutMs) {
  await sleep(400);
  const cur = window.__ecomplan;
  if (!cur) break;
  if (cur.error) { siteError = String(cur.error); break; }
  if (cur.ready && (cur.graphFingerprint !== before.fingerprint || cur.publishedAt !== before.publishedAt)) {
    done = true;
    break;
  }
}

const toasts = [...document.querySelectorAll('.toast, .toast-body')]
  .map((t) => clean(t.innerText))
  .filter(Boolean);
const effectiveInputs = (window.__ecomplan.graph && window.__ecomplan.graph.scanInputs) || {};
const clamped = {};
for (const [id, asked] of Object.entries(requested)) {
  if (String(effectiveInputs[id]) !== String(asked)) clamped[id] = { asked, applied: effectiveInputs[id] };
}

if (!done) {
  return fail(OP, siteError ? 'E_VALIDATION' : 'E_SCAN_TIMEOUT',
    siteError ? '站点拒绝了这次扫描：' + siteError : '等待新图超时（' + timeoutMs + 'ms）',
    { waitedMs: Date.now() - started, siteError, points, toasts, effectiveInputs, clamped });
}

return pass(OP, {
  ...graphView(window.__ecomplan.graph),
  unchanged: false,
  points,
  waitedMs: Date.now() - started,
  requested,
  effectiveInputs,
  clamped,
  toasts,
  fingerprint: window.__ecomplan.graphFingerprint || null,
});
