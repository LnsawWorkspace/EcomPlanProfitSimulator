const ORIGIN = 'https://ecomplanprofitsimulator.lnsaw.com';

const REPORT_METRICS = [
  ['orderCount', 'totalOrderCount', '付款单量', '单'],
  ['validOrderCount', 'totalValidOrderCount', '有效单量', '单'],
  ['gmv', 'totalGMV', '付款金额', '元'],
  ['saleAmount', 'totalSaleAmount', '销售额（含税）', '元'],
  ['revenue', 'totalRevenue', '收入', '元'],
  ['adCost', 'totalAdvertisingMoney', '广告费', '元'],
  ['totalCost', 'totalCost', '总成本', '元'],
  ['profit', 'totalProfit', '利润', '元'],
  ['adReturnRate', 'totalROI_Advertising', '推广回报率', '%'],
  ['costProfitRate', 'totalROI_Business', '成本利润率', '%'],
  ['profitRate', 'totalProfit_Per', '利润率', '%'],
  ['refundCost', 'totalRefundCost', '成本损失', '元'],
  ['refundProfit', 'totalRefundProfit', '利润损失', '元'],
  ['roi', 'ext_roi', 'ROI（输入值）', ''],
  ['netRoi', 'ext_jroi', '净 ROI', ''],
  ['taxAdd15', 'ext_roi_15', '15% 口径调增', '元'],
  ['taxAdd30', 'ext_roi_30', '30% 口径调增', '元'],
];

const REPORT_TAX = [
  ['vatOutput', 'vatOutput', '销项税'],
  ['vatInput', 'vatInput', '进项税'],
  ['vatDeemed', 'vatDeemed', '视同销售补税'],
  ['vatPayable', 'vatPayable', '应纳增值税'],
  ['taxable15', 'taxable_15', '15% 口径调增后应纳税所得额'],
  ['incomeTax15', 'tax_15', '15% 口径所得税参考'],
  ['taxable30', 'taxable_30', '30% 口径调增后应纳税所得额'],
  ['incomeTax30', 'tax_30', '30% 口径所得税参考'],
];

const REPORT_DERIVED = [
  ['refundRate', 'funnelRefundRate'],
  ['taxRate', 'funnelTaxRate'],
  ['effectiveOrderRate', 'effectiveOrderRate'],
  ['keyRefundRate', 'keyRefundRate'],
  ['refundRateText', 'refundRateText'],
  ['refundEffOrders', 'refundEffOrders'],
  ['refundGrossOrders', 'refundGrossOrders'],
];

const REPORT_TABLES = [
  ['goods', 'reportTableGoods', 'Report_Container_Goods'],
  ['gift', 'reportTableGift', 'Report_Container_Gift'],
  ['expense', 'reportTableExpense', 'Report_Container_Expense'],
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clean = (s) => (s === null || s === undefined ? '' : String(s)).replace(/\s+/g, ' ').trim();

function toNumber(s) {
  if (s === null || s === undefined) return null;
  const t = String(s).replace(/[,\s¥￥%]/g, '');
  if (t === '' || t === '--' || t === '—') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function fail(op, code, message, detail) {
  return {
    ok: false,
    op,
    at: new Date().toISOString(),
    error: { code, message: String(message || code), detail: detail === undefined ? null : detail },
  };
}

function pass(op, data) {
  return { ok: true, op, at: new Date().toISOString(), data };
}

function elText(id) {
  const el = document.getElementById(id);
  if (!el) return null;
  return clean(el.innerText !== undefined ? el.innerText : el.textContent);
}

function readNumberEl(id) {
  const el = document.getElementById(id);
  if (!el) return { exists: false, text: null, value: null };
  const text = clean(el.innerText !== undefined ? el.innerText : el.textContent);
  return { exists: true, text, value: toNumber(text) };
}

async function waitReady(timeoutMs) {
  const limit = timeoutMs === undefined ? 20000 : timeoutMs;
  const started = Date.now();
  let api = null;
  while (Date.now() - started < limit) {
    api = window.__ecomplan;
    if (!api) {
      return { code: 'E_NOT_SITE', message: '找不到 window.__ecomplan：不是 ecomplan 站点页面', detail: { url: location.href } };
    }
    if (api.error) {
      return {
        code: 'E_SITE_ERROR',
        message: '页面报错：' + api.error,
        detail: { siteError: api.error, page: api.page, version: api.version },
      };
    }
    if (api.ready) return null;
    await sleep(150);
  }
  api = window.__ecomplan;
  return {
    code: 'E_NOT_READY',
    message: '等待 __ecomplan.ready 超时（' + limit + 'ms）',
    detail: { page: api && api.page, version: api && api.version, domReady: !!(api && api.domReady), waitedMs: Date.now() - started },
  };
}

async function preflight(op, expectedPage, timeoutMs) {
  const api = window.__ecomplan;
  if (!api) {
    return fail(op, 'E_NOT_SITE', '找不到 window.__ecomplan：不是 ecomplan 站点页面', { url: location.href });
  }
  if (expectedPage && api.page !== expectedPage) {
    return fail(op, 'E_PAGE_MISMATCH', '当前页是 ' + api.page + '，此操作需要 ' + expectedPage, {
      page: api.page,
      expectedPage,
      url: location.href,
    });
  }
  const w = await waitReady(timeoutMs);
  if (w) return fail(op, w.code, w.message, w.detail);
  return null;
}

function dtoUnwrap(value) {
  if (Array.isArray(value)) return value.map(dtoUnwrap);
  if (value && typeof value === 'object') {
    if (Object.prototype.hasOwnProperty.call(value, 'value')) {
      const raw = value.value;
      if (raw === null || raw === undefined) return null;
      if (typeof raw === 'number' || typeof raw === 'boolean') return raw;
      if (typeof raw === 'string') {
        const t = raw.trim();
        if (t !== '' && /^-?\d+(?:\.\d+)?$/.test(t)) return Number(t);
        return raw;
      }
      return dtoUnwrap(raw);
    }
    const out = {};
    for (const k of Object.keys(value)) {
      if (k === 'options' || k === 'precision') continue;
      out[k] = dtoUnwrap(value[k]);
    }
    return out;
  }
  if (typeof value === 'string') {
    const t = value.trim();
    if (t !== '' && /^-?\d+(?:\.\d+)?$/.test(t)) return Number(t);
  }
  return value;
}

function idbOpen(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('indexedDB.open(' + name + ') failed'));
  });
}

function idbGetAll(db, storeName) {
  return new Promise((resolve, reject) => {
    if (!db.objectStoreNames.contains(storeName)) return resolve([]);
    const req = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error || new Error('getAll(' + storeName + ') failed'));
  });
}

function readTableMatrix(tableId, tbodyId) {
  const tb = document.getElementById(tbodyId);
  if (!tb) return null;
  const table = document.getElementById(tableId) || tb.closest('table');
  return {
    headers: table ? [...table.querySelectorAll('thead th')].map((th) => clean(th.innerText)) : [],
    rows: [...tb.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td,th')].map(cellText)),
  };
}

function cellText(td) {
  const main = td.querySelector && td.querySelector('.rp-cell-main');
  const sub = td.querySelector && td.querySelector('.rp-cell-sub');
  if (main || sub) {
    return [main ? clean(main.innerText) : '', sub ? clean(sub.innerText) : ''].filter(Boolean).join(' | ');
  }
  return clean(td.innerText);
}
