const OP = 'readCompare';
const pre = await preflight(OP, 'planReportCompare');
if (pre) return pre;

const api = window.__ecomplan;
const d = api.data;
if (!d || typeof d !== 'object') {
  return fail(OP, 'E_CONTRACT_DRIFT', '方案对比页没有发布 __ecomplan.data', { page: api.page });
}

return pass(OP, {
  page: 'planReportCompare',
  url: location.href,
  title: document.title,
  interfaceVersion: api.version || null,
  workspace: d.workspace || null,
  baselineId: d.baselineId || null,
  order: d.order || [],
  plans: d.plans || [],
  skippedCount: d.skippedCount || 0,
  hint: 'baselineId 是基准列；order 是显示顺序；skippedCount>0 时说明 URL 里的 planIds 有无效项。',
});
