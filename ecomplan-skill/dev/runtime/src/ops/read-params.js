const OP = 'readParams';
const pre = await preflight(OP, 'planParams');
if (pre) return pre;

const api = window.__ecomplan;
const ids = api.ids || {};
const base = {
  page: 'planParams',
  url: location.href,
  title: document.title,
  ids,
  interfaceVersion: api.version || null,
  note: api.note || null,
};

if (api.data === null || api.data === undefined) {
  return pass(OP, {
    ...base,
    empty: true,
    saved: false,
    hint: api.note || '新方案：尚无已保存参数',
  });
}

const NEED = [
  'modelPlanParamsSale',
  'modelPlanParamsRefund',
  'modelPlanParamsGoods',
  'modelPlanParamsGift',
  'modelPlanParamsExpensePerOrder',
  'modelPlanParamsExpenseMNPerOrder',
  'modelPlanParamsExpenseFixed',
  'modelPlanParamsAdvertising',
];
const missing = NEED.filter((k) => !(k in api.data));
if (missing.length) {
  return fail(OP, 'E_CONTRACT_DRIFT', '参数页 __ecomplan.data 缺少契约字段：' + missing.join(', '), { missing });
}

const d = dtoUnwrap(api.data);
const counts = {
  goods: d.modelPlanParamsGoods.length,
  gifts: d.modelPlanParamsGift.length,
  expensePerOrder: d.modelPlanParamsExpensePerOrder.length,
  expenseMNPerOrder: d.modelPlanParamsExpenseMNPerOrder.length,
  expenseFixed: d.modelPlanParamsExpenseFixed.length,
};

const refund = d.modelPlanParamsRefund || {};
const refundSum = Number((
  Number(refund.refundBefPer || 0) +
  Number(refund.refundIngPer || 0) +
  Number(refund.refundAftPer || 0)
).toFixed(6));
const refundTotal = Number(refund.refundTotalPer);
const checks = {
  refundSumMatchesTotal: Number.isFinite(refundTotal)
    ? { ok: Math.abs(refundSum - refundTotal) < 0.0002, sumOfThree: refundSum, refundTotalPer: refundTotal }
    : null,
  hasGoodsRow: counts.goods > 0,
  hasAdvertisingName: clean(d.modelPlanParamsAdvertising && d.modelPlanParamsAdvertising.name).length > 0,
};

return pass(OP, {
  ...base,
  empty: false,
  saved: true,
  planId: d.id || null,
  createdAt: d.createdAt || null,
  updatedAt: d.updatedAt || null,
  values: {
    sale: d.modelPlanParamsSale,
    refund: d.modelPlanParamsRefund,
    goods: d.modelPlanParamsGoods,
    gift: d.modelPlanParamsGift,
    expensePerOrder: d.modelPlanParamsExpensePerOrder,
    expenseMNPerOrder: d.modelPlanParamsExpenseMNPerOrder,
    expenseFixed: d.modelPlanParamsExpenseFixed,
    advertising: d.modelPlanParamsAdvertising,
  },
  counts,
  checks,
  hint: '读的是已保存参数（__ecomplan.data）。改完必须 saveParams 再 readParams 回读。',
});
