// 写操作分发器。只改 CALL.action / CALL.args，然后整段传给 browser_evaluate。
// 每个动作都会在返回前回读 DOM / __ecomplan，失败时不会假报成功。
const CALL = {
  action: 'selectGroup',
  args: {},
};

const OP = 'act';
const A = CALL.args || {};
const action = CALL.action;

const nowToasts = () => [...document.querySelectorAll('.toast, .toast-body, .alert')]
  .map((t) => clean(t.innerText)).filter(Boolean);
const dialogShown = (id) => {
  const el = document.getElementById(id);
  return !!el && el.classList.contains('show');
};
const waitUntil = async (fn, timeoutMs = 5000, stepMs = 100) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (fn()) return true;
    await sleep(stepMs);
  }
  return false;
};
const wbData = () => (window.__ecomplan && window.__ecomplan.data) || {};
const groupNode = (id) => [...document.querySelectorAll('.group-item[data-group-id]')]
  .find((e) => e.dataset.groupId === id) || null;
const planNode = (id) => [...document.querySelectorAll('.plan-item[data-plan-id]')]
  .find((e) => e.dataset.planId === id) || null;
const dataRowCount = (tableId) => [...document.querySelectorAll('#' + tableId + ' tbody tr')]
  .filter((tr) => {
    if (tr.classList.contains('table-empty-row')) return false;
    const first = tr.querySelector('td');
    const text = first ? clean(first.innerText) : '';
    return text !== '' && !/^暂无/.test(text);
  }).length;

function setDomValue(id, value) {
  const el = document.getElementById(id);
  if (!el) return { id, missing: true };
  el.focus();
  el.value = String(value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.blur();
  return { id, value: el.value };
}

const PARAM_FIELD_MAP = {
  salePrice: 'sale_price',
  payOrderQuantity: 'sale_Number',
  refundBefPer: 'refund_bef_per',
  refundIngPer: 'refund_ing_per',
  refundAftPer: 'refund_aft_per',
  advertisingName: 'advertising_name',
  advertisingRoi: 'advertising_roi',
  advertisingRate: 'advertising_rate',
  advertisingRefundBefRec: 'advertising_refund_bef_rec',
  advertisingRefundIngRec: 'advertising_refund_ing_rec',
  advertisingRefundAftRec: 'advertising_refund_aft_rec',
};

async function doSelectGroup() {
  const pre = await preflight(OP, 'workbench');
  if (pre) return pre;
  const d = wbData();
  const groups = d.groups || [];
  const g = groups.find((x) => (A.groupId && x.id === A.groupId) || (A.groupName && x.name === A.groupName));
  if (!g) return fail(OP, 'E_NOT_FOUND', '找不到方案组', { args: A, groups: groups.map((x) => ({ id: x.id, name: x.name })) });
  if (d.activeGroupId === g.id) return pass(OP, { action, group: g, alreadyActive: true });
  const node = groupNode(g.id);
  if (!node) return fail(OP, 'E_NOT_FOUND', '方案组节点不在当前页（可能在分页外）', { group: g });
  node.click();
  const ok = await waitUntil(() => wbData().activeGroupId === g.id, 4000);
  if (!ok) return fail(OP, 'E_WRITE_FAILED', '点击方案组后 activeGroupId 未变', { toasts: nowToasts(), activeGroupId: wbData().activeGroupId });
  return pass(OP, { action, group: g, alreadyActive: false });
}

async function doCreateGroup() {
  const pre = await preflight(OP, 'workbench');
  if (pre) return pre;
  const name = clean(A.name);
  if (!name) return fail(OP, 'E_ARGS', 'createGroup 需要 name');
  const before = new Set((wbData().groups || []).map((g) => g.id));
  const exists = (wbData().groups || []).find((g) => g.name === name);
  if (exists) return fail(OP, 'E_ALREADY_EXISTS', '同名方案组已存在：' + name, { existingId: exists.id });
  const btn = document.getElementById('create-group-btn');
  if (!btn) return fail(OP, 'E_CONTRACT_DRIFT', '找不到 #create-group-btn');
  btn.click();
  if (!(await waitUntil(() => dialogShown('group-edit-modal'), 3000))) {
    return fail(OP, 'E_MODAL_NOT_OPEN', '点击新建方案组后弹窗未出现', { dialogs: [...document.querySelectorAll('.ui-dialog.show')].map((e) => e.id) });
  }
  setDomValue('group-name-input', name);
  if (A.description !== undefined && A.description !== null) setDomValue('group-description-input', A.description);
  document.getElementById('save-group-btn').click();
  const ok = await waitUntil(() => (wbData().groups || []).some((g) => !before.has(g.id) && g.name === name), 8000);
  if (!ok) {
    return fail(OP, 'E_WRITE_FAILED', '创建方案组失败；toasts 里通常有原因（例如重名）', {
      toasts: nowToasts(),
      dialogStillOpen: dialogShown('group-edit-modal'),
      groups: (wbData().groups || []).map((g) => ({ id: g.id, name: g.name })),
    });
  }
  const g = (wbData().groups || []).find((x) => !before.has(x.id) && x.name === name);
  const node = groupNode(g.id);
  let selected = false;
  if (node) {
    node.click();
    selected = await waitUntil(() => wbData().activeGroupId === g.id, 4000);
  }
  return pass(OP, { action, group: g, selected });
}

async function doCreatePlan() {
  const pre = await preflight(OP, 'workbench');
  if (pre) return pre;
  const name = clean(A.name);
  if (!name) return fail(OP, 'E_ARGS', 'createPlan 需要 name');
  const d = wbData();
  if (!d.activeGroupId) return fail(OP, 'E_NO_ACTIVE_GROUP', '先选中一个方案组，再新建方案');
  const before = new Set((d.plans || []).map((p) => p.id));
  document.getElementById('create-plan-btn').click();
  if (!(await waitUntil(() => dialogShown('plan-edit-modal'), 3000))) {
    return fail(OP, 'E_MODAL_NOT_OPEN', '点击新建方案后弹窗未出现');
  }
  setDomValue('plan-name-input', name);
  if (A.description !== undefined && A.description !== null) setDomValue('plan-description-input', A.description);
  document.getElementById('save-plan-btn').click();
  const ok = await waitUntil(() => (wbData().plans || []).some((p) => !before.has(p.id) && p.name === name), 8000);
  if (!ok) {
    return fail(OP, 'E_WRITE_FAILED', '创建方案失败', {
      toasts: nowToasts(),
      dialogStillOpen: dialogShown('plan-edit-modal'),
      plans: (wbData().plans || []).map((p) => ({ id: p.id, name: p.name })),
    });
  }
  const p = (wbData().plans || []).find((x) => !before.has(x.id) && x.name === name);
  return pass(OP, { action, plan: p, groupId: d.activeGroupId });
}

async function doDeletePlan() {
  const pre = await preflight(OP, 'workbench');
  if (pre) return pre;
  const p = (wbData().plans || []).find((x) => x.id === A.planId);
  if (!p) return fail(OP, 'E_NOT_FOUND', '当前方案组的列表里找不到 planId', { planId: A.planId });
  if (A.confirmName !== p.name) {
    return fail(OP, 'E_CONFIRM_REQUIRED', '删除方案需要 confirmName 精确等于方案名（用户明确确认后再填）', { expectedConfirmName: p.name });
  }
  const node = planNode(p.id);
  if (!node) return fail(OP, 'E_NOT_FOUND', '方案卡不在 DOM 里');
  const del = node.querySelector('.plan-delete-btn');
  if (!del) return fail(OP, 'E_CONTRACT_DRIFT', '方案卡没有 .plan-delete-btn');
  del.click();
  if (!(await waitUntil(() => dialogShown('remove-plan-confirm-modal'), 3000))) {
    return fail(OP, 'E_MODAL_NOT_OPEN', '删除确认弹窗未出现');
  }
  document.getElementById('remove-plan-confirm-btn').click();
  const ok = await waitUntil(() => !(wbData().plans || []).some((x) => x.id === p.id), 8000);
  if (!ok) return fail(OP, 'E_WRITE_FAILED', '删除方案后列表里仍存在该方案', { toasts: nowToasts() });
  return pass(OP, { action, deletedPlanId: p.id, deletedName: p.name });
}

async function doDeleteGroup() {
  const pre = await preflight(OP, 'workbench');
  if (pre) return pre;
  const d = wbData();
  const g = (d.groups || []).find((x) => x.id === d.activeGroupId);
  if (!g) return fail(OP, 'E_NOT_FOUND', '没有激活的方案组可删');
  if (A.confirmName !== g.name) {
    return fail(OP, 'E_CONFIRM_REQUIRED', '删除方案组需要 confirmName 精确等于组名（用户明确确认后再填）', { expectedConfirmName: g.name });
  }
  const del = document.getElementById('remove-group-btn');
  if (!del) return fail(OP, 'E_CONTRACT_DRIFT', '找不到 #remove-group-btn');
  del.click();
  if (!(await waitUntil(() => dialogShown('remove-group-confirm-modal'), 3000))) {
    return fail(OP, 'E_MODAL_NOT_OPEN', '删除确认弹窗未出现');
  }
  document.getElementById('remove-group-confirm-btn').click();
  const ok = await waitUntil(() => !(wbData().groups || []).some((x) => x.id === g.id), 8000);
  if (!ok) return fail(OP, 'E_WRITE_FAILED', '删除方案组后列表里仍存在该组', { toasts: nowToasts() });
  return pass(OP, { action, deletedGroupId: g.id, deletedName: g.name });
}

async function doCloseDialogs() {
  const before = [...document.querySelectorAll('.ui-dialog.show')].map((e) => e.id);
  for (const dlg of [...document.querySelectorAll('.ui-dialog.show')]) {
    const close = dlg.querySelector('[data-ui-close]');
    if (close) close.click();
  }
  const ok = await waitUntil(() => document.querySelectorAll('.ui-dialog.show').length === 0, 3000);
  return ok ? pass(OP, { action, closed: before }) : fail(OP, 'E_WRITE_FAILED', '有弹窗没关掉', { remaining: [...document.querySelectorAll('.ui-dialog.show')].map((e) => e.id) });
}

async function doFillParams() {
  const pre = await preflight(OP, 'planParams');
  if (pre) return pre;
  const fields = A.fields || {};
  const plan = [];
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined || v === '') continue;
    if (k === 'saleMethod') {
      if (!['cost', 'fair'].includes(v)) return fail(OP, 'E_ARGS', 'saleMethod 只能是 cost 或 fair');
      const id = v === 'fair' ? 'sale_method_fair' : 'sale_method_cost';
      if (!document.getElementById(id)) return fail(OP, 'E_CONTRACT_DRIFT', '找不到单选 #' + id);
      plan.push({ kind: 'radio', k, v, id });
      continue;
    }
    const id = PARAM_FIELD_MAP[k] || (document.getElementById(k) ? k : null);
    if (!id) return fail(OP, 'E_UNKNOWN_FIELD', 'fillParams 不认识字段：' + k, { known: Object.keys(PARAM_FIELD_MAP) });
    plan.push({ kind: 'value', k, v, id });
  }
  const applied = [];
  for (const item of plan) {
    if (item.kind === 'radio') {
      document.getElementById(item.id).click();
      applied.push({ field: item.k, value: item.v, checked: document.getElementById(item.id).checked });
    } else {
      applied.push({ field: item.k, ...setDomValue(item.id, item.v) });
    }
  }
  await sleep(200);
  return pass(OP, { action, applied, skipped: Object.keys(fields).filter((k) => fields[k] === null || fields[k] === undefined || fields[k] === ''), toasts: nowToasts() });
}

function goodsConfig(kind) {
  if (kind === 'goods') return { prefix: 'goods', modal: 'paramsModal_Goods', open: '#paramsModal_Goods', submit: 'addGoodsBtn', table: 'goodsTable' };
  return { prefix: 'gift', modal: 'paramsModal_Gift', open: '#paramsModal_Gift', submit: 'addGiftBtn', table: 'giftTable' };
}

async function doAddGoodsLike(kind) {
  const pre = await preflight(OP, 'planParams');
  if (pre) return pre;
  const cfg = goodsConfig(kind);
  const name = clean(A.name);
  if (!name) return fail(OP, 'E_ARGS', '需要 name');
  const modify = A.rowIndex !== null && A.rowIndex !== undefined;
  const beforeCount = dataRowCount(cfg.table);
  if (modify) {
    const btn = document.querySelectorAll('#' + cfg.table + ' tbody tr .modify')[A.rowIndex];
    if (!btn) return fail(OP, 'E_OUT_OF_RANGE', 'rowIndex 越界：' + A.rowIndex, { rows: beforeCount });
    btn.click();
  } else {
    const opener = document.querySelector('[data-ui-open="' + cfg.open + '"]') || document.querySelector('button[data-bs-target="' + cfg.open + '"]');
    if (!opener) return fail(OP, 'E_CONTRACT_DRIFT', '找不到新增按钮：' + cfg.open);
    opener.click();
  }
  if (!(await waitUntil(() => dialogShown(cfg.modal), 3000))) {
    return fail(OP, 'E_MODAL_NOT_OPEN', '商品/赠品弹窗未出现：' + cfg.modal);
  }
  if (kind === 'gift' && A.subjectType) {
    const id = A.subjectType === '视同销售' ? 'gift-deemedSale' : (A.subjectType === '销售费用' ? 'gift-salesExpense' : null);
    if (!id) return fail(OP, 'E_ARGS', 'subjectType 只能是 视同销售 / 销售费用');
    document.getElementById(id).click();
  }
  const p = cfg.prefix + '-';
  const set = (suffix, v) => (v === null || v === undefined || v === '' ? null : setDomValue(p + suffix, v));
  const inRate = A.inputRate === undefined || A.inputRate === null ? null : Number(A.inputRate);
  const outRate = A.outputRate === undefined || A.outputRate === null ? null : Number(A.outputRate);
  const convRate = outRate !== null ? outRate : (inRate !== null ? inRate : null);
  const inc = A.costIncTax === undefined || A.costIncTax === null ? null : Number(A.costIncTax);
  const exc = A.costExcTax === undefined || A.costExcTax === null ? null : Number(A.costExcTax);
  let incToSet = inc;
  let excToSet = exc;
  if (convRate !== null) {
    if (incToSet === null && excToSet !== null) incToSet = excToSet * (1 + convRate / 100);
    if (excToSet === null && incToSet !== null) excToSet = incToSet / (1 + convRate / 100);
  }

  set('name', name);
  set('num', A.quantity);
  set('input_rate', A.inputRate);
  set('output_rate', A.outputRate);
  if (incToSet !== null) set('cost_withtax', incToSet.toFixed(4));
  if (excToSet !== null) set('cost_notax', excToSet.toFixed(4));
  set('fair_value', A.fairValue);
  set('purchase_amount', A.purchaseAmount);
  set('purchase_quantity', A.purchaseQuantity);
  set('refund_bef_rec', A.refundBefRec);
  set('refund_ing_rec', A.refundIngRec);
  set('refund_aft_rec', A.refundAftRec);

  document.getElementById(cfg.submit).click();
  const expected = modify ? beforeCount : beforeCount + 1;
  const ok = await waitUntil(() => dataRowCount(cfg.table) === expected, 2500);
  if (!ok) {
    return fail(OP, 'E_WRITE_FAILED', '提交后行数没有按预期变化', {
      beforeCount,
      afterCount: dataRowCount(cfg.table),
      toasts: nowToasts(),
      dialogStillOpen: dialogShown(cfg.modal),
    });
  }
  const afterCount = dataRowCount(cfg.table);
  const rows = [...document.querySelectorAll('#' + cfg.table + ' tbody tr')].map((tr) => [...tr.querySelectorAll('td')].slice(0, -1).map((td) => clean(td.innerText)));
  return pass(OP, { action, kind, modify, rowIndex: A.rowIndex === undefined ? null : A.rowIndex, beforeCount, afterCount, addedRows: afterCount - beforeCount, toasts: nowToasts(), rows });
}

async function doAddExpense() {
  const pre = await preflight(OP, 'planParams');
  if (pre) return pre;
  const GROUPS = {
    perOrder: { prefix: 'expensePerOrder', modal: '#paramsModal_ExpensePerOrder', submit: 'addexpensePerOrderBtn', table: 'expensePerOrderTable' },
    mnPerOrder: { prefix: 'expenseMNPerOrder', modal: '#paramsModal_ExpenseMNPerOrder', submit: 'addexpenseMNPerOrderBtn', table: 'expenseMNPerOrderTable' },
    fixed: { prefix: 'expenseFixed', modal: '#paramsModal_ExpenseFixed', submit: 'addexpenseFixedBtn', table: 'expenseFixedTable' },
  };
  const g = GROUPS[A.group];
  if (!g) return fail(OP, 'E_ARGS', 'group 只能是 perOrder / mnPerOrder / fixed');
  const name = clean(A.name);
  if (!name) return fail(OP, 'E_ARGS', '需要 name');
  const type = A.type || (A.percent !== undefined && A.percent !== null ? 'percent' : 'money');
  if (!['money', 'percent'].includes(type)) return fail(OP, 'E_ARGS', 'type 只能是 money / percent');
  if (type === 'percent' && (!A.base || A.base === '-')) {
    return fail(OP, 'E_ARGS', '百分比支出必须给 base（来源字段），否则不提交');
  }
  if (A.group === 'mnPerOrder' && (A.orderPer === undefined || A.orderPer === null || Number(A.orderPer) <= 0)) {
    return fail(OP, 'E_ARGS', '部分订单支出必须给 orderPer（>0），否则金额恒为 0');
  }
  const modify = A.rowIndex !== null && A.rowIndex !== undefined;
  const beforeCount = dataRowCount(g.table);
  if (modify) {
    const btn = document.querySelectorAll('#' + g.table + ' tbody tr .modify')[A.rowIndex];
    if (!btn) return fail(OP, 'E_OUT_OF_RANGE', 'rowIndex 越界：' + A.rowIndex, { rows: beforeCount });
    btn.click();
  } else {
    const opener = document.querySelector('[data-ui-open="' + g.modal + '"]') || document.querySelector('button[data-bs-target="' + g.modal + '"]');
    if (!opener) return fail(OP, 'E_CONTRACT_DRIFT', '找不到新增按钮：' + g.modal);
    opener.click();
  }
  if (!(await waitUntil(() => dialogShown(g.modal.slice(1)), 3000))) {
    return fail(OP, 'E_MODAL_NOT_OPEN', '支出弹窗未出现：' + g.modal);
  }

  const p = g.prefix;
  const costTypeId = p + (type === 'percent' ? '-cost_type_percent' : '-cost_type_money');
  if (!document.getElementById(costTypeId)) return fail(OP, 'E_CONTRACT_DRIFT', '找不到成本类型单选：' + costTypeId);
  document.getElementById(costTypeId).click();
  if (g.prefix !== 'expenseFixed' && A.withTax !== undefined && A.withTax !== null) {
    const taxId = p + (A.withTax ? '-with_tax' : '-no_tax');
    if (!document.getElementById(taxId)) return fail(OP, 'E_CONTRACT_DRIFT', '找不到含税单选：' + taxId);
    document.getElementById(taxId).click();
  }
  if (type === 'percent') {
    const sel = document.getElementById(p + '-base');
    if (!sel) return fail(OP, 'E_CONTRACT_DRIFT', '找不到来源字段下拉：' + p + '-base');
    let opts = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 1500) {
      opts = [...sel.options].map((o) => o.value);
      if (opts.includes(A.base)) break;
      await sleep(100);
    }
    if (!opts.includes(A.base)) {
      return fail(OP, 'E_BAD_BASE', '来源字段选项里没有：' + A.base, { options: opts, type, group: A.group });
    }
    sel.value = A.base;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const set = (suffix, v) => (v === null || v === undefined || v === '' ? null : setDomValue(p + '-' + suffix, v));
  set('name', name);
  set('value', type === 'percent' ? A.percent : A.money);
  set('input_rate', A.inputRate);
  if (A.group === 'mnPerOrder') {
    set('order_per', A.orderPer);
    set('refund_bef_per', A.refundBefPer);
    set('refund_ing_per', A.refundIngPer);
    set('refund_aft_per', A.refundAftPer);
  }
  if (A.group !== 'fixed') {
    set('refund_bef_rec', A.refundBefRec);
    set('refund_ing_rec', A.refundIngRec);
    set('refund_aft_rec', A.refundAftRec);
  }

  document.getElementById(g.submit).click();
  const expected = modify ? beforeCount : beforeCount + 1;
  const ok = await waitUntil(() => dataRowCount(g.table) === expected, 2500);
  if (!ok) {
    return fail(OP, 'E_WRITE_FAILED', '提交后行数没有按预期变化', {
      beforeCount,
      afterCount: dataRowCount(g.table),
      toasts: nowToasts(),
      dialogStillOpen: dialogShown(g.modal.slice(1)),
    });
  }
  const afterCount = dataRowCount(g.table);
  return pass(OP, {
    action,
    group: A.group,
    type,
    modify,
    rowIndex: A.rowIndex === undefined ? null : A.rowIndex,
    beforeCount,
    afterCount,
    addedRows: afterCount - beforeCount,
    toasts: nowToasts(),
  });
}

async function doSaveParams() {
  const pre = await preflight(OP, 'planParams');
  if (pre) return pre;
  const before = window.__ecomplan.publishedAt || null;
  const beforeUpdatedAt = (window.__ecomplan.data && window.__ecomplan.data.updatedAt) || null;
  const btn = document.getElementById('savePlanParams');
  if (!btn) return fail(OP, 'E_CONTRACT_DRIFT', '找不到 #savePlanParams');
  btn.click();
  const ok = await waitUntil(() => (window.__ecomplan.publishedAt || null) !== before, 8000);
  if (!ok) {
    return fail(OP, 'E_SAVE_FAILED', '点击保存后未观察到新的 publish（可能是校验未通过）', {
      toasts: nowToasts(),
      siteError: window.__ecomplan.error || null,
      publishedAt: window.__ecomplan.publishedAt || null,
      updatedAt: (window.__ecomplan.data && window.__ecomplan.data.updatedAt) || null,
    });
  }
  return pass(OP, {
    action,
    savedAt: window.__ecomplan.publishedAt,
    updatedAt: (window.__ecomplan.data && window.__ecomplan.data.updatedAt) || null,
    previousUpdatedAt: beforeUpdatedAt,
    toasts: nowToasts(),
    hint: '已观察到 publish；再跑 readParams 回读并比较字段。',
  });
}

switch (action) {
  case 'selectGroup': return await doSelectGroup();
  case 'createGroup': return await doCreateGroup();
  case 'createPlan': return await doCreatePlan();
  case 'deletePlan': return await doDeletePlan();
  case 'deleteGroup': return await doDeleteGroup();
  case 'closeDialogs': return await doCloseDialogs();
  case 'fillParams': return await doFillParams();
  case 'addGoods': return await doAddGoodsLike('goods');
  case 'addGift': return await doAddGoodsLike('gift');
  case 'addExpense': return await doAddExpense();
  case 'saveParams': return await doSaveParams();
  default:
    return fail(OP, 'E_UNKNOWN_ACTION', '未知动作：' + action, {
      known: ['selectGroup', 'createGroup', 'createPlan', 'deletePlan', 'deleteGroup', 'closeDialogs', 'fillParams', 'addGoods', 'addGift', 'addExpense', 'saveParams'],
    });
}
