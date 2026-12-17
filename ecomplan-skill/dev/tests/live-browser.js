// Live contract suite — Playwright code function, executed through the Playwright MCP tool
// (`browser_run_code_unsafe`), after `node tools/serve.mjs` is running on 127.0.0.1:8765.
// It uses read-only ops plus the UI-only selectGroup action. No data is written.
async (page) => {
  const DEV = 'http://127.0.0.1:8765/';
  const ORIGIN = 'https://ecomplanprofitsimulator.lnsaw.com';
  const checks = [];
  const note = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail === undefined ? null : detail });
  const contract = await (await fetch(DEV + 'contract/site.json')).json();

  const op = (name, args) => page.evaluate(async ({ name, args }) => {
    let src = await (await fetch('http://127.0.0.1:8765/runtime/ops/' + name + '.js')).text();
    if (name === 'act') src = src.replace(/const CALL = \{[\s\S]*?\n\s*\};/, 'const CALL = ' + JSON.stringify(args) + ';');
    return await (0, eval)('(' + src + ')')();
  }, { name, args });

  const goto = async (url) => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  };
  const missingIds = (pageKey) => page.evaluate((ids) => ids.filter((id) => !document.getElementById(id)), contract.pages[pageKey].requiredIds || []);
  const checkIds = async (pageKey) => {
    const missing = await missingIds(pageKey);
    note(`requiredIds:${pageKey}`, missing.length === 0, missing);
  };
  const paramUrl = (ws, g, p) => `${ORIGIN}${contract.pages.planParams.path}?workspaceId=${encodeURIComponent(ws)}&groupId=${encodeURIComponent(g)}&planId=${encodeURIComponent(p)}`;
  const reportUrl = (ws, g, p) => `${ORIGIN}${contract.pages.planReport.path}?workspaceId=${encodeURIComponent(ws)}&groupId=${encodeURIComponent(g)}&planId=${encodeURIComponent(p)}`;
  const graphUrl = (key, ws, g, p) => `${ORIGIN}${contract.pages[key].path}?workspaceId=${encodeURIComponent(ws)}&groupId=${encodeURIComponent(g)}&planId=${encodeURIComponent(p)}`;

  // 1. workbench
  await goto(`${ORIGIN}${contract.pages.workbench.path}`);
  let r = await op('probe');
  note('probe:workbench', r.ok && r.data.status === 'ready' && r.data.interfaceOk && r.data.page === 'workbench', r.ok ? { status: r.data.status, v: r.data.interfaceVersion } : r.error);
  if (!r.ok) return { checks, failed: checks.filter((c) => !c.pass).length, stopped: 'workbench probe failed' };
  await checkIds('workbench');
  let state = await op('read-state');
  note('read-state:ok', state.ok && !!state.data.workspaceId && Array.isArray(state.data.groups), state.ok ? { ws: state.data.workspaceId, groups: state.data.groups.length } : state.error);
  if (!state.ok) return { checks, failed: checks.filter((c) => !c.pass).length, stopped: 'read-state failed' };

  const ws = state.data.workspaceId;
  const groupList = state.data.groups;
  const allPlans = [];
  for (const g of groupList) {
    const sel = await op('act', { action: 'selectGroup', args: { groupId: g.id } });
    note(`selectGroup:${g.name}`, sel.ok, sel.ok ? null : sel.error);
    const s2 = await op('read-state');
    if (s2.ok) for (const p of s2.data.plans || []) allPlans.push({ id: p.id, name: p.name, groupId: g.id, groupName: g.name });
  }
  note('allPlans>=2', allPlans.length >= 2, allPlans.length);
  if (allPlans.length < 2) return { checks, failed: checks.filter((c) => !c.pass).length, stopped: 'need at least 2 plans' };

  // 2. pick a saved plan for params/report/graph (prefer the seeded full-cost knitting plan)
  let chosen = null;
  for (const p of allPlans.slice(0, 12)) {
    await goto(paramUrl(ws, p.groupId, p.id));
    const pv = await op('probe');
    if (!pv.ok || pv.data.page !== 'planParams') continue;
    const pp = await op('read-params');
    if (pp.ok && pp.data.saved && pp.data.counts.goods > 0) { chosen = p; break; }
  }
  note('found saved plan', !!chosen, chosen);
  if (!chosen) return { checks, failed: checks.filter((c) => !c.pass).length, stopped: 'no saved plan with goods found' };

  await goto(paramUrl(ws, chosen.groupId, chosen.id));
  r = await op('probe');
  note('probe:planParams', r.ok && r.data.status === 'ready' && r.data.page === 'planParams' && r.data.interfaceOk, r.ok ? { v: r.data.interfaceVersion } : r.error);
  await checkIds('planParams');
  const params = await op('read-params');
  note('readParams:ok', params.ok && params.data.saved === true && params.data.empty === false, params.ok ? { counts: params.data.counts } : params.error);
  if (params.ok) {
    note('readParams:idsMatch', JSON.stringify(params.data.ids) === JSON.stringify({ workspaceId: ws, groupId: chosen.groupId, planId: chosen.id }), params.data.ids);
    note('readParams:hasGoods', params.data.counts.goods > 0, params.data.counts);
    note('readParams:refundCheck', !params.data.checks.refundSumMatchesTotal || params.data.checks.refundSumMatchesTotal.ok === true);
  }
  // wrong-page must fail with E_PAGE_MISMATCH
  const wrong = await op('read-report');
  note('wrong page => E_PAGE_MISMATCH', wrong.ok === false && wrong.error && wrong.error.code === 'E_PAGE_MISMATCH', wrong.ok ? 'returned ok' : wrong.error.code);

  // 3. report
  await goto(reportUrl(ws, chosen.groupId, chosen.id));
  r = await op('probe');
  note('probe:planReport', r.ok && r.data.status === 'ready' && r.data.page === 'planReport' && r.data.interfaceOk, r.ok ? { v: r.data.interfaceVersion } : r.error);
  await checkIds('planReport');
  const report = await op('read-report');
  note('readReport:ok', report.ok, report.ok ? null : report.error);
  if (report.ok) {
    note('readReport:17 metrics', Object.keys(report.data.metrics).length === 17, Object.keys(report.data.metrics).length);
    note('readReport:8 tax', Object.keys(report.data.tax).length === 8, Object.keys(report.data.tax).length);
    note('readReport:checks all ok', Object.values(report.data.checks).every((c) => c.ok === true), Object.fromEntries(Object.entries(report.data.checks).map(([k, v]) => [k, v.ok])));
    note('readReport:profit numeric', typeof report.data.metrics.profit.value === 'number', report.data.metrics.profit.value);
    note('readReport:3 tables', Object.keys(report.data.tables).length === 3, Object.keys(report.data.tables));
    note('readReport:table headers', report.data.tables.expense.headers.length >= 5, report.data.tables.expense.headers);
  }

  // 4. six graphs
  const graphKeys = Object.keys(contract.pages).filter((k) => /^planReport.*Graph$/.test(k));
  note('contract has 6 graphs', graphKeys.length === 6, graphKeys.length);
  for (const key of graphKeys) {
    await goto(graphUrl(key, ws, chosen.groupId, chosen.id));
    const pr = await op('probe');
    note(`probe:${key}`, pr.ok && pr.data.status === 'ready' && pr.data.page === key && pr.data.interfaceOk, pr.ok ? { status: pr.data.status } : pr.error);
    await checkIds(key);
    const gr = await op('read-graph');
    note(`readGraph:${key}`, gr.ok && gr.data.graphType === contract.pages[key].graphType && !!gr.data.analysis && !gr.data.analysis.error, gr.ok ? { type: gr.data.graphType, fp: gr.data.fingerprint } : gr.error);
  }

  // 5. summary + compare (any two plan ids from the workspace)
  const ids = [...new Set(allPlans.map((p) => p.id))].slice(0, 2);
  const planIds = ids.map(encodeURIComponent).join(',');
  await goto(`${ORIGIN}${contract.pages.planReportSummary.path}?workspaceId=${encodeURIComponent(ws)}&planIds=${planIds}`);
  await checkIds('planReportSummary');
  const sum = await op('read-summary');
  note('readSummary:ok', sum.ok, sum.ok ? null : sum.error);
  if (sum.ok) {
    note('readSummary:checks', Object.values(sum.data.checks).every((v) => v === true), sum.data.checks);
    note('readSummary:planCount', sum.data.planCount === 2 && sum.data.skippedPlanIds.length === 0, { n: sum.data.planCount, skipped: sum.data.skippedPlanIds });
    note('readSummary:weights', Object.keys(sum.data.rates).length === 3, sum.data.rates);
  }

  await goto(`${ORIGIN}${contract.pages.planReportCompare.path}?workspaceId=${encodeURIComponent(ws)}&planIds=${planIds}`);
  await checkIds('planReportCompare');
  const cmp = await op('read-compare');
  note('readCompare:ok', cmp.ok, cmp.ok ? null : cmp.error);
  if (cmp.ok) {
    note('readCompare:plans', cmp.data.plans.length === 2 && cmp.data.skippedCount === 0, { n: cmp.data.plans.length, skipped: cmp.data.skippedCount });
    note('readCompare:baseline', cmp.data.baselineId === ids[0], { baseline: cmp.data.baselineId, first: ids[0] });
  }

  const failed = checks.filter((c) => !c.pass);
  return { checks, passed: checks.length - failed.length, failed: failed.length, chosen: { name: chosen.name, id: chosen.id }, workspaceId: ws, planIds: ids };
}
