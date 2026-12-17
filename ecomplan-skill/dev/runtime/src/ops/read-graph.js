const OP = 'readGraph';
const OPTIONS = (typeof options !== 'undefined' && options) || {};
const FULL = OPTIONS.detail === 'full';
const api = window.__ecomplan;
if (!api) return fail(OP, 'E_NOT_SITE', '找不到 window.__ecomplan：不是 ecomplan 站点页面', { url: location.href });

const GRAPH_META = {
  planReportRoiGraph: { name: 'ROI 曲线', type: 'line', container: 'roi-graph-container-d3' },
  planReportSaleGraph: { name: '售价曲线', type: 'line', container: 'sale-graph-container-d3' },
  planReportVolumeGraph: { name: '单量曲线', type: 'line', container: 'volume-graph-container-d3' },
  planReportSaleVolumeGraph: { name: '售价 × 单量 热力图', type: 'heatmap', container: 'saleVolume-graph-container-d3' },
  planReportRoiSaleGraph: { name: 'ROI × 售价 热力图', type: 'heatmap', container: 'roiSale-graph-container-d3' },
  planReportRoiVolumeGraph: { name: 'ROI × 单量 热力图', type: 'heatmap', container: 'roiVolume-graph-container-d3' },
};
const meta = GRAPH_META[api.page];
if (!meta) {
  return fail(OP, 'E_PAGE_MISMATCH', '当前页不是 6 张敏感性分析图之一：' + api.page, { page: api.page });
}

const pre = await preflight(OP, api.page);
if (pre) return pre;

const graph = window.__ecomplan.graph;
if (!graph) {
  return fail(OP, 'E_NOT_READY', '页面 ready=true 但 __ecomplan.graph 还没有发布', { page: api.page });
}

let analysis = null;
if (graph.type === 'line') {
  if (!Array.isArray(graph.x) || !Array.isArray(graph.series) || !graph.series.length) {
    return fail(OP, 'E_CONTRACT_DRIFT', '折线图 graph 结构不符：缺 x/series', { keys: Object.keys(graph) });
  }
  analysis = __analyzeLine(graph);
} else if (graph.type === 'heatmap') {
  if (!Array.isArray(graph.x) || !Array.isArray(graph.y) || !Array.isArray(graph.cells)) {
    return fail(OP, 'E_CONTRACT_DRIFT', '热力图 graph 结构不符：缺 x/y/cells', { keys: Object.keys(graph) });
  }
  analysis = __analyzeHeatmap(graph);
} else {
  return fail(OP, 'E_CONTRACT_DRIFT', '未知 graph.type：' + graph.type, { keys: Object.keys(graph) });
}

const data = {
  page: api.page,
  name: meta.name,
  graphType: graph.type,
  url: location.href,
  title: document.title,
  ids: api.ids || null,
  interfaceVersion: api.version || null,
  fingerprint: window.__ecomplan.graphFingerprint || null,
  scanInputs: graph.scanInputs || {},
  detail: FULL ? 'full' : 'summary',
  analysis,
  hint: FULL
    ? (graph.type === 'heatmap'
        ? 'analysis.byX / byY 给出每个切片的最优坐标；全量 cells 在 graph.cells。'
        : '保本点看 analysis.zeroCross / profitableRanges；不要用热力图算率。')
    : '默认 summary（不含原始 graph）。要完整 x/series/cells：graph({detail:"full"})。',
};
if (FULL) {
  data.graph = graph;
} else {
  data.graphSummary = {
    type: graph.type,
    xLength: Array.isArray(graph.x) ? graph.x.length : 0,
    yLength: Array.isArray(graph.y) ? graph.y.length : null,
    seriesNames: Array.isArray(graph.series) ? graph.series.map((s) => s.name) : null,
    cellCount: Array.isArray(graph.cells) ? graph.cells.length : null,
  };
}
return pass(OP, data);
