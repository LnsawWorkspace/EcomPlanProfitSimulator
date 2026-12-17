const OP = 'readSummary';
const pre = await preflight(OP, 'planReportSummary');
if (pre) return pre;

const api = window.__ecomplan;
const d = api.data;
if (!d || typeof d !== 'object') {
  return fail(OP, 'E_CONTRACT_DRIFT', '汇总报告没有发布 __ecomplan.data', { page: api.page });
}

const sum = (key) => (d.plans || []).reduce((acc, p) => acc + Number(p[key] || 0), 0);
const near = (a, b) => Math.abs(a - b) <= 0.02;
const checks = {
  planCountMatches: d.planCount === (d.plans || []).length,
  profitSumMatchesTotals: d.totals ? near(sum('profit'), Number(d.totals.profit)) : null,
  revenueSumMatchesTotals: d.totals ? near(sum('revenue'), Number(d.totals.revenue)) : null,
  noSkippedPlans: !(d.skippedPlanIds && d.skippedPlanIds.length),
};

return pass(OP, {
  page: 'planReportSummary',
  url: location.href,
  title: document.title,
  interfaceVersion: api.version || null,
  workspace: d.workspace || null,
  planCount: d.planCount,
  skippedPlanIds: d.skippedPlanIds || [],
  totals: d.totals || null,
  rates: d.rates || null,
  costStructure: d.costStructure || null,
  refundCostStructure: d.refundCostStructure || null,
  waterfall: d.waterfall || [],
  charts: d.charts || null,
  details: d.details || null,
  plans: d.plans || [],
  checks,
  unitsNote: 'totals 单位元；rates 是小数（0.1352 = 13.52%）。率是加权口径，不是各方案率的平均。',
  hint: '固定支出按各方案分别计入：多个方案共用同一笔固定费用时，汇总会重复计入。',
});
