const OP = 'probe';
// 这个编号只属于 window.__ecomplan 这套“调试接口”，不是 ecomplan-skill 的技能版本。
// 两者是两码事：当前数值同为 2.1.0，但互不影响（改技能版本不用改这里；改接口才改这里）。
// 接口校验只在这里做；其他 op 不携带任何版本号。
const INTERFACE_VERSION = '2.1.0';
function interfaceInfo() {
  const api = window.__ecomplan || null;
  return {
    interfaceVersion: api ? api.version : null,
    interfaceOk: !!api && api.version === INTERFACE_VERSION,
    page: api ? api.page : null,
    ids: api ? api.ids : null,
    domReady: !!(api && api.domReady),
    ready: !!(api && api.ready),
    error: api && api.error ? String(api.error) : null,
    publishedAt: api ? api.publishedAt || null : null,
  };
}

const api = window.__ecomplan;
if (!api) {
  return fail(OP, 'E_NOT_SITE', '找不到 window.__ecomplan：不是 ecomplan 站点页面', { url: location.href });
}

const started = Date.now();
let status = 'ready';
if (api.error) status = 'error';
else if (!api.ready) {
  const w = await waitReady(20000);
  if (w) status = w.code === 'E_SITE_ERROR' ? 'error' : 'not_ready';
}

const current = window.__ecomplan;
const dataSummary = (() => {
  if (!current || current.data === undefined) return { present: false };
  if (current.data === null) return { present: true, type: 'null', note: current.note || null };
  if (Array.isArray(current.data)) return { present: true, type: 'array', length: current.data.length };
  if (typeof current.data === 'object') return { present: true, type: 'object', keys: Object.keys(current.data) };
  return { present: true, type: typeof current.data };
})();

const graph = current && current.graph ? current.graph : null;
const info = interfaceInfo();
return pass(OP, {
  ...info,
  url: location.href,
  title: document.title,
  status,
  waitedMs: Date.now() - started,
  data: dataSummary,
  graph: graph
    ? {
        type: graph.type || null,
        keys: Object.keys(graph),
        xLength: Array.isArray(graph.x) ? graph.x.length : null,
        yLength: Array.isArray(graph.y) ? graph.y.length : null,
        seriesCount: Array.isArray(graph.series) ? graph.series.length : null,
        cellCount: Array.isArray(graph.cells) ? graph.cells.length : null,
        fingerprint: current.graphFingerprint || null,
        scanInputs: graph.scanInputs || null,
      }
    : null,
  interfaceOk: info.interfaceOk,
  contractHint: info.interfaceOk ? null : 'window.__ecomplan.version 与契约 interfaceVersion 不一致（期望 ' + INTERFACE_VERSION + '）：先核对调试接口，不要继续读数字',
});
