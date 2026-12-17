// Live contract suite — Playwright code function, executed through Playwright MCP
// (`browser_run_code_unsafe`), with `node tools/serve.mjs` running on 127.0.0.1:8765.
// It boots the single runtime kit via the dev server, then calls window.__ec methods.
async (page) => {
  const DEV = 'http://127.0.0.1:8765/';
  const ORIGIN = 'https://ecomplanprofitsimulator.lnsaw.com';
  const checks = [];
  const note = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail === undefined ? null : detail });
  const contract = await (await fetch(DEV + 'contract/site.json')).json();

  const boot = async () => page.evaluate(async (dev) => {
    const src = await (await fetch(dev + 'runtime/ecomplan.js', { cache: 'no-store' })).text();
    (0, eval)(src);
    return await window.__ec.probe();
  }, DEV);
  const call = (name, ...args) => page.evaluate(({ name, args }) => window.__ec[name](...args), { name, args });
  const goto = async (url) => { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }); };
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
  let r = await boot();
  note('probe:workbench', r.ok && r.data.status === 'ready' && r.data.interfaceOk && r.data.page === 'workbench', r.ok ? { status: r.data.status, v: r.data.interfaceVersion } : r.error);
  note('boot exposes window.__ec', await page.evaluate(() => !!window.__ec && typeof window.__ec.report === 'function'));
  if (!r.ok) return { checks, failed: checks.filter((c) => !c.pass).length, stopped: 'workbench probe failed' };
  await checkIds('workbench');
  let state = await call('state');
  note('state:ok', state.ok && !!state.data.workspaceId && Array.isArray(state.data.groups), state.ok ? { ws: state.data.workspaceId, groups: state.data.groups.length } : state.error);
  if (!state.ok) return { checks, failed: checks.filter((c) => !c.pass).length, stopped: 'state failed' };

  const ws = state.data.workspaceId;
  const groupList = state.data.groups;
  const allPlans = [];
  for (const g of groupList) {
    const sel = await call('act', { action: 'selectGroup', args: { groupId: g.id } });
    note(`selectGroup:${g.name}`, sel.ok, sel.ok ? null : sel.error);
    const s2 = await call('state');
    if (s2.ok) for (const p of s2.data.plans || []) allPlans.push({ id: p.id, name: p.name, groupId: g.id, groupName: g.name });
  }
  note('allPlans>=2', allPlans.length >= 2, allPlans.length);
  if (allPlans.length < 2) return { checks, failed: checks.filter((c) => !c.pass).length, stopped: 'need at least 2 plans' };

  // 2. pick a saved plan
  let chosen = null;
  for (const p of allPlans.slice(0, 12)) {
    await goto(paramUrl(ws, p.groupId, p.id));
    const pv = await boot();
    if (!pv.ok || pv.data.page !== 'planParams') continue;
    const pp = await call('params');
    if (pp.ok && pp.data.saved && pp.data.counts.goods > 0) { chosen = p; break; }
  }
  note('found saved plan', !!chosen, chosen);
  if (!chosen) return { checks, failed: checks.filter((c) => !c.pass).length, stopped: 'no saved plan with goods found' };

  await goto(paramUrl(ws, chosen.groupId, chosen.id));
  r = await boot();
  note('probe:planParams', r.ok && r.data.status === 'ready' && r.data.page === 'planParams' && r.data.interfaceOk, r.ok ? { v: r.data.interfaceVersion } : r.error);
  await checkIds('planParams');
  const params = await call('params');
  note('params:ok', params.ok && params.data.saved === true && params.data.empty === false, params.ok ? { counts: params.data.counts } : params.error);
  if (params.ok) {
    note('params:idsMatch', JSON.stringify(params.data.ids) === JSON.stringify({ workspaceId: ws, groupId: chosen.groupId, planId: chosen.id }), params.data.ids);
    note('params:hasGoods', params.data.counts.goods > 0, params.data.counts);
    note('params:refundCheck', !params.data.checks.refundSumMatchesTotal || params.data.checks.refundSumMatchesTotal.ok === true);
  }
  const wrong = await call('report');
  note('wrong page => E_PAGE_MISMATCH', wrong.ok === false && wrong.error && wrong.error.code === 'E_PAGE_MISMATCH', wrong.ok ? 'returned ok' : wrong.error.code);

  // 3. report: summary default, full on demand
  await goto(reportUrl(ws, chosen.groupId, chosen.id));
  r = await boot();
  note('probe:planReport', r.ok && r.data.status === 'ready' && r.data.page === 'planReport' && r.data.interfaceOk, r.ok ? { v: r.data.interfaceVersion } : r.error);
  await checkIds('planReport');
  const report = await call('report');
  note('report:ok', report.ok, report.ok ? null : report.error);
  if (report.ok) {
    note('report:17 metrics', Object.keys(report.data.metrics).length === 17, Object.keys(report.data.metrics).length);
    note('report:summary has no tables', report.data.tables === undefined && report.data.detail === 'summary');
    note('report:tax brief numbers', Object.keys(report.data.tax).length === 8 && typeof report.data.tax.vatOutput === 'number');
    note('report:checks all ok', Object.values(report.data.checks).every((c) => c.ok === true), Object.fromEntries(Object.entries(report.data.checks).map(([k, v]) => [k, v.ok])));
    note('report:profit numeric', typeof report.data.metrics.profit.value === 'number', report.data.metrics.profit.value);
    note('report:summary size', JSON.stringify(report).length < 4000, JSON.stringify(report).length);
    const fields = await call('report', { fields: ['profit', 'revenue'] });
    note('report:fields', fields.ok && Object.keys(fields.data.metrics).join(',') === 'profit,revenue', fields.ok ? Object.keys(fields.data.metrics) : fields.error);
    const full = await call('report', { detail: 'full' });
    note('report:full has 3 tables', full.ok && Object.keys(full.data.tables).length === 3, full.ok ? Object.keys(full.data.tables) : full.error);
    note('report:full has derived', full.ok && !!full.data.derived);
    note('report:full table headers', full.ok && full.data.tables.expense.headers.length >= 5, full.ok ? full.data.tables.expense.headers : null);
    note('report:full size > summary', full.ok && JSON.stringify(full).length > JSON.stringify(report).length);
  }

  // 4. six graphs + scan on the ROI graph
  const graphKeys = Object.keys(contract.pages).filter((k) => /^planReport.*Graph$/.test(k));
  note('contract has 6 graphs', graphKeys.length === 6, graphKeys.length);
  for (const key of graphKeys) {
    await goto(graphUrl(key, ws, chosen.groupId, chosen.id));
    const pr = await boot();
    note(`probe:${key}`, pr.ok && pr.data.status === 'ready' && pr.data.page === key && pr.data.interfaceOk, pr.ok ? { status: pr.data.status } : pr.error);
    await checkIds(key);
    const gr = await call('graph');
    note(`graph:${key}`, gr.ok && gr.data.graphType === contract.pages[key].graphType && !!gr.data.analysis && !gr.data.analysis.error, gr.ok ? { type: gr.data.graphType, fp: gr.data.fingerprint } : gr.error);
    note(`graph:${key} summary has no graph`, gr.ok && gr.data.graph === undefined && !!gr.data.graphSummary);
    if (key === 'planReportRoiGraph' && gr.ok) {
      const gf = await call('graph', { detail: 'full' });
      note('graph:full has raw series', gf.ok && Array.isArray(gf.data.graph.series) && gf.data.graph.series.length === 7, gf.ok ? gf.data.graph.series.length : gf.error);
      const gs = await call('graph');
      note('graph:summary much smaller than full', gf.ok && JSON.stringify(gs).length < JSON.stringify(gf).length / 2);
      const sc = await call('scan', { inputs: { 'roi-graph-end': 5.5 } });
      note('scan:ok', sc.ok && sc.data.points === 46 && !sc.data.unchanged, sc.ok ? { points: sc.data.points, waitedMs: sc.data.waitedMs } : sc.error);
      note('scan:default no graph array', sc.ok && sc.data.graph === undefined && sc.data.detail === 'summary');
    }
  }

  // 5. summary + compare
  const ids = [...new Set(allPlans.map((p) => p.id))].slice(0, 2);
  const planIds = ids.map(encodeURIComponent).join(',');
  await goto(`${ORIGIN}${contract.pages.planReportSummary.path}?workspaceId=${encodeURIComponent(ws)}&planIds=${planIds}`);
  await boot();
  await checkIds('planReportSummary');
  const sum = await call('summary');
  note('summary:ok', sum.ok, sum.ok ? null : sum.error);
  if (sum.ok) {
    note('summary:checks', Object.values(sum.data.checks).every((v) => v === true), sum.data.checks);
    note('summary:planCount', sum.data.planCount === 2 && sum.data.skippedPlanIds.length === 0, { n: sum.data.planCount, skipped: sum.data.skippedPlanIds });
    note('summary:weights', Object.keys(sum.data.rates).length === 3, sum.data.rates);
  }

  await goto(`${ORIGIN}${contract.pages.planReportCompare.path}?workspaceId=${encodeURIComponent(ws)}&planIds=${planIds}`);
  await boot();
  await checkIds('planReportCompare');
  const cmp = await call('compare');
  note('compare:ok', cmp.ok, cmp.ok ? null : cmp.error);
  if (cmp.ok) {
    note('compare:plans', cmp.data.plans.length === 2 && cmp.data.skippedCount === 0, { n: cmp.data.plans.length, skipped: cmp.data.skippedCount });
    note('compare:baseline', cmp.data.baselineId === ids[0], { baseline: cmp.data.baselineId, first: ids[0] });
  }

  const failed = checks.filter((c) => !c.pass);
  return { checks, passed: checks.length - failed.length, failed: failed.length, chosen: { name: chosen.name, id: chosen.id }, workspaceId: ws, planIds: ids };
}
