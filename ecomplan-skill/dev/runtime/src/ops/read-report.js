const OP = 'readReport';
const OPTIONS = (typeof options !== 'undefined' && options) || {};
const DETAIL = (OPTIONS.detail === 'full' || OPTIONS.tables === true) ? 'full' : 'summary';
const FIELDS = Array.isArray(OPTIONS.fields) ? OPTIONS.fields : null;
const pre = await preflight(OP, 'planReport');
if (pre) return pre;

const api = window.__ecomplan;
const missing = [];
const metrics = {};
for (const [key, id, name, unit] of REPORT_METRICS) {
  const r = readNumberEl(id);
  if (!r.exists) { missing.push(id); continue; }
  metrics[key] = { id, name, unit, text: r.text, value: r.value };
}
const tax = {};
for (const [key, id, name] of REPORT_TAX) {
  const r = readNumberEl(id);
  if (!r.exists) { missing.push(id); continue; }
  tax[key] = { id, name, text: r.text, value: r.value };
}
const derived = {};
for (const [key, id] of REPORT_DERIVED) {
  const r = readNumberEl(id);
  if (!r.exists) { missing.push(id); continue; }
  derived[key] = { id, text: r.text, value: r.value };
}
if (missing.length) {
  return fail(OP, 'E_CONTRACT_DRIFT', '报告页缺少契约字段：' + missing.join(', '), { missing });
}

const tables = {};
for (const [key, tableId, tbodyId] of REPORT_TABLES) {
  const matrix = readTableMatrix(tableId, tbodyId);
  let footer = null;
  const tb = document.getElementById(tbodyId);
  const tf = tb && tb.closest('table') ? tb.closest('table').querySelector('tfoot') : null;
  if (tf) footer = [...tf.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td,th')].map(cellText));
  tables[key] = { tableId, tbodyId, headers: matrix ? matrix.headers : [], rows: matrix ? matrix.rows : [], footer };
}

const v = (key) => metrics[key] ? metrics[key].value : null;
const near = (a, b) => (a === null || b === null ? null : Math.abs(a - b) <= 0.05);
const profit = v('profit');
const revenue = v('revenue');
const totalCost = v('totalCost');
const saleAmount = v('saleAmount');
const vatOutput = tax.vatOutput.value;
const vatInput = tax.vatInput.value;
const vatDeemed = tax.vatDeemed.value;
const vatPayable = tax.vatPayable.value;
const profitRate = v('profitRate');
const costProfitRate = v('costProfitRate');

const checks = {
  profitEqualsRevenueMinusCost: {
    ok: near(Number((revenue - totalCost).toFixed(2)), profit),
    computed: Number((revenue - totalCost).toFixed(2)),
    reported: profit,
  },
  revenueEqualsSaleAmountMinusOutputVat: {
    ok: near(Number((saleAmount - vatOutput).toFixed(2)), revenue),
    computed: Number((saleAmount - vatOutput).toFixed(2)),
    reported: revenue,
  },
  vatPayableEqualsOutputMinusInputPlusDeemed: {
    ok: near(Number((vatOutput - vatInput + vatDeemed).toFixed(2)), vatPayable),
    computed: Number((vatOutput - vatInput + vatDeemed).toFixed(2)),
    reported: vatPayable,
  },
  profitRateMatchesProfitOverRevenue: {
    ok: near(Number((profit / revenue * 100).toFixed(2)), profitRate),
    computed: Number((profit / revenue * 100).toFixed(2)),
    reported: profitRate,
  },
  costProfitRateMatchesProfitOverCost: {
    ok: near(Number((profit / totalCost * 100).toFixed(2)), costProfitRate),
    computed: Number((profit / totalCost * 100).toFixed(2)),
    reported: costProfitRate,
  },
};

const unknownFields = FIELDS ? FIELDS.filter((k) => !Object.prototype.hasOwnProperty.call(metrics, k)) : [];
if (unknownFields.length) {
  return fail(OP, 'E_UNKNOWN_FIELD', 'report.fields 里有未知指标：' + unknownFields.join(', '), { unknownFields, available: Object.keys(metrics) });
}
const chosenMetrics = FIELDS ? Object.fromEntries(FIELDS.map((k) => [k, metrics[k]])) : metrics;
const briefTax = Object.fromEntries(Object.keys(tax).map((k) => [k, tax[k].value]));
const data = {
  page: 'planReport',
  url: location.href,
  title: document.title,
  ids: api.ids || null,
  interfaceVersion: api.version || null,
  planName: clean((document.getElementById('report-plan-title') || {}).innerText) || null,
  reportId: api.data ? api.data.id || null : null,
  computedAt: api.data ? api.data.createdAt || null : null,
  profitState: clean((document.getElementById('profit-state') || {}).innerText) || null,
  unitsNote: '百分数按百分数点返回：-54.42 表示 -54.42%；金额单位是元。',
  detail: DETAIL,
  metrics: chosenMetrics,
  tax: DETAIL === 'full' ? tax : briefTax,
  checks,
  emptyMetrics: Object.keys(metrics).filter((k) => metrics[k].value === null),
  hint: DETAIL === 'full'
    ? '数值只来自本次报告 DOM；checks.ok === false 时以页面数字为准并停下排查。'
    : '默认 summary（不含 tables/derived）。要全量明细：report({detail:"full"})，或 report({tables:true})；只要部分指标：report({fields:["profit","revenue"]})。',
};
if (DETAIL === 'full') {
  data.derived = derived;
  data.tables = tables;
}
return pass(OP, data);
