// Live E2E write suite (Playwright code function via browser_run_code_unsafe) — uses window.__ec.
// Creates a uniquely named group + plan, fills params, saves, verifies via read-back, reads report,
// then deletes its own plan and group through the UI. Requires node tools/serve.mjs on 127.0.0.1:8765.
async (page) => {
  const ORIGIN = 'https://ecomplanprofitsimulator.lnsaw.com';
  const DEV = 'http://127.0.0.1:8765/';
  const tag = 'v2.1 E2E ' + new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const groupName = tag + ' 组';
  const planName = tag + ' 方案';
  const checks = [];
  const note = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail === undefined ? null : detail });

  const boot = async () => page.evaluate(async (dev) => {
    const src = await (await fetch(dev + 'runtime/ecomplan.js', { cache: 'no-store' })).text();
    (0, eval)(src);
    return await window.__ec.probe();
  }, DEV);
  const call = (name, ...args) => page.evaluate(({ name, args }) => window.__ec[name](...args), { name, args });
  const goto = async (url) => page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const pUrl = (ws, g, p) => `${ORIGIN}/page/planParams/planParams.html?workspaceId=${encodeURIComponent(ws)}&groupId=${encodeURIComponent(g)}&planId=${encodeURIComponent(p)}`;
  const rUrl = (ws, g, p) => `${ORIGIN}/page/planReport/planReport.html?workspaceId=${encodeURIComponent(ws)}&groupId=${encodeURIComponent(g)}&planId=${encodeURIComponent(p)}`;
  let ctx = { ws: null, groupId: null, planId: null };
  try {
    await goto(`${ORIGIN}/page/workbench/workbench.html`);
    await boot();
    const state = await call('state');
    note('state before', state.ok && !!state.data.workspaceId, state.ok ? state.data.workspaceId : state.error);
    if (!state.ok) throw new Error('no state');
    ctx.ws = state.data.workspaceId;

    const cg = await call('act', { action: 'createGroup', args: { name: groupName, description: 'v2.1 自动化回归，成功后会删除' } });
    note('createGroup', cg.ok && cg.data.selected === true, cg.ok ? cg.data.group : cg.error);
    if (!cg.ok) throw new Error('createGroup failed');
    ctx.groupId = cg.data.group.id;

    const cp = await call('act', { action: 'createPlan', args: { name: planName, description: 'v2.1 E2E' } });
    note('createPlan', cp.ok, cp.ok ? cp.data.plan : cp.error);
    if (!cp.ok) throw new Error('createPlan failed');
    ctx.planId = cp.data.plan.id;

    await goto(pUrl(ctx.ws, ctx.groupId, ctx.planId));
    let r = await boot();
    note('probe params', r.ok && r.data.status === 'ready' && r.data.page === 'planParams', r.ok ? r.data.status : r.error);
    let pp = await call('params');
    note('new plan is empty', pp.ok && pp.data.empty === true, pp.ok ? pp.data : pp.error);

    const fp = await call('act', {
      action: 'fillParams',
      args: { fields: { salePrice: 100, payOrderQuantity: 100, refundBefPer: 0, refundIngPer: 0, refundAftPer: 0 } },
    });
    note('fillParams', fp.ok && fp.data.applied.length === 5, fp.ok ? fp.data.applied.length : fp.error);

    const ag = await call('act', {
      action: 'addGoods',
      args: { name: '测试商品', quantity: 1, costIncTax: 30, inputRate: 13, outputRate: 13, refundBefRec: 100, refundIngRec: 100, refundAftRec: 100 },
    });
    note('addGoods adds 1 row', ag.ok && ag.data.addedRows === 1, ag.ok ? { before: ag.data.beforeCount, after: ag.data.afterCount } : ag.error);

    const gft = await call('act', {
      action: 'addGift',
      args: { name: '测试赠品', subjectType: '销售费用', quantity: 1, costIncTax: 5, inputRate: 13, outputRate: 13, refundBefRec: 100, refundIngRec: 100, refundAftRec: 100 },
    });
    note('addGift adds 1 row', gft.ok && gft.data.addedRows === 1, gft.ok ? gft.data : gft.error);

    const ae1 = await call('act', {
      action: 'addExpense',
      args: { group: 'perOrder', name: '测试每单费用', type: 'money', money: 1, inputRate: 6, refundBefRec: 0, refundIngRec: 0, refundAftRec: 0 },
    });
    note('addExpense money adds 1', ae1.ok && ae1.data.addedRows === 1, ae1.ok ? { before: ae1.data.beforeCount, after: ae1.data.afterCount } : ae1.error);

    const ae2 = await call('act', {
      action: 'addExpense',
      args: { group: 'perOrder', name: '测试百分比费用', type: 'percent', percent: 5, base: '售价', withTax: true, inputRate: 6, refundBefRec: 0, refundIngRec: 0, refundAftRec: 0 },
    });
    note('addExpense percent adds 1', ae2.ok && ae2.data.addedRows === 1, ae2.ok ? { before: ae2.data.beforeCount, after: ae2.data.afterCount } : ae2.error);

    const ae3 = await call('act', {
      action: 'addExpense',
      args: { group: 'mnPerOrder', name: '测试部分订单费用', type: 'money', money: 2, orderPer: 10, inputRate: 6, refundBefPer: 0, refundIngPer: 0, refundAftPer: 0, refundBefRec: 0, refundIngRec: 0, refundAftRec: 0 },
    });
    note('addExpense mnPerOrder adds 1', ae3.ok && ae3.data.addedRows === 1, ae3.ok ? { before: ae3.data.beforeCount, after: ae3.data.afterCount } : ae3.error);

    const ae4 = await call('act', {
      action: 'addExpense',
      args: { group: 'fixed', name: '测试固定费用', type: 'money', money: 300, inputRate: 6 },
    });
    note('addExpense fixed adds 1', ae4.ok && ae4.data.addedRows === 1, ae4.ok ? { before: ae4.data.beforeCount, after: ae4.data.afterCount } : ae4.error);

    const sv = await call('act', { action: 'saveParams', args: {} });
    note('saveParams publishes', sv.ok && !!sv.data.savedAt, sv.ok ? sv.data.savedAt : sv.error);
    if (!sv.ok) throw new Error('save failed');

    pp = await call('params');
    note('params after save', pp.ok && pp.data.saved === true, pp.ok ? pp.data.counts : pp.error);
    if (pp.ok) {
      note('saved salePrice 100', pp.data.values.sale.salePrice === 100);
      note('saved payOrderQuantity 100', pp.data.values.sale.payOrderQuantity === 100);
      note('saved goods cost 30', pp.data.values.goods.length === 1 && pp.data.values.goods[0].valueIncTax === 30);
      note('saved 1 gift 销售费用', pp.data.counts.gifts === 1 && pp.data.values.gift[0].subjectType === '销售费用');
      note('saved 2 perOrder expenses', pp.data.counts.expensePerOrder === 2);
      note('saved percent expense', pp.data.values.expensePerOrder[1].valuePercentage === 0.05 && pp.data.values.expensePerOrder[1].base === '售价');
      note('saved mnPerOrder expense', pp.data.counts.expenseMNPerOrder === 1 && pp.data.values.expenseMNPerOrder[0].orderPer === 0.1);
      note('saved fixed expense', pp.data.counts.expenseFixed === 1 && pp.data.values.expenseFixed[0].valueMoney === 300);
    }

    await goto(rUrl(ctx.ws, ctx.groupId, ctx.planId));
    r = await boot();
    note('probe report', r.ok && r.data.status === 'ready' && r.data.page === 'planReport', r.ok ? r.data.status : r.error);
    const rep = await call('report');
    note('report after write', rep.ok && Object.values(rep.data.checks).every((x) => x.ok === true), rep.ok ? rep.data.metrics.profit.value : rep.error);
    if (rep.ok) {
      note('e2e report numbers numeric', typeof rep.data.metrics.profit.value === 'number' && typeof rep.data.metrics.revenue.value === 'number');
      note('e2e profit identity', rep.data.checks.profitEqualsRevenueMinusCost.ok === true);
      note('e2e no missing core metric', rep.data.emptyMetrics.every((k) => k === 'adReturnRate' || k === 'roi' || k === 'netRoi'), rep.data.emptyMetrics);
    }
  } catch (e) {
    note('suite exception', false, String(e && e.message || e));
  } finally {
    try {
      if (ctx.groupId && ctx.planId) {
        await goto(`${ORIGIN}/page/workbench/workbench.html`);
        await boot();
        const ss = await call('state');
        if (ss.ok) {
          const sel = await call('act', { action: 'selectGroup', args: { groupId: ctx.groupId } });
          note('cleanup select group', sel.ok, sel.ok ? null : sel.error);
          const dp = await call('act', { action: 'deletePlan', args: { planId: ctx.planId, confirmName: planName } });
          note('cleanup deletePlan', dp.ok, dp.ok ? null : dp.error);
          const dg = await call('act', { action: 'deleteGroup', args: { confirmName: groupName } });
          note('cleanup deleteGroup', dg.ok, dg.ok ? null : dg.error);
          const after = await call('state');
          note('cleanup gone', after.ok && !after.data.groups.some((g) => g.id === ctx.groupId), after.ok ? after.data.groups.length : after.error);
        }
      }
    } catch (e) {
      note('cleanup exception', false, String(e && e.message || e));
    }
  }

  const failed = checks.filter((c) => !c.pass);
  return { checks, passed: checks.length - failed.length, failed: failed.length, tag, groupId: ctx.groupId, planId: ctx.planId };
}
