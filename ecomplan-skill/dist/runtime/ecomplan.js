// ecomplan runtime kit — 在站点页 eval 后得到 window.__ec。
(function () {
  'use strict';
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
  // Pure helpers. No DOM, no timers, no side effects.

  function __round4(n) {
    return Number(Number(n).toFixed(4));
  }

  function __interpolateZero(x0, x1, y0, y1) {
    if (y1 === y0) return x0;
    return x0 + ((0 - y0) / (y1 - y0)) * (x1 - x0);
  }

  function __zeroCrossings(xs, ys) {
    const out = [];
    for (let i = 1; i < Math.min(xs.length, ys.length); i++) {
      const a = ys[i - 1];
      const b = ys[i];
      if ((a < 0 && b >= 0) || (a >= 0 && b < 0)) {
        out.push(__round4(__interpolateZero(xs[i - 1], xs[i], a, b)));
      }
    }
    return out;
  }

  function __analyzeLine(graph) {
    const xs = (graph.x || []).map(Number);
    const series = (graph.series || []).map((s) => ({
      name: s.name,
      data: (s.data || []).map(Number),
    }));
    const pick = (name) => series.find((s) => s.name === name) || null;
    const profit = pick('利润');
    if (!profit || profit.data.length < 2) {
      return { error: 'NO_PROFIT_SERIES', message: '图中没有可用的「利润」序列' };
    }
    const y = profit.data;

    const zeroCross = __zeroCrossings(xs, y);
    const ranges = [];
    let start = null;
    if (y[0] >= 0) start = xs[0];
    for (let i = 1; i < y.length; i++) {
      const prev = y[i - 1];
      const cur = y[i];
      if (prev < 0 && cur >= 0) {
        start = __interpolateZero(xs[i - 1], xs[i], prev, cur);
      } else if (prev >= 0 && cur < 0) {
        ranges.push([__round4(start), __round4(__interpolateZero(xs[i - 1], xs[i], prev, cur))]);
        start = null;
      }
    }
    if (start !== null) ranges.push([__round4(start), xs[xs.length - 1]]);

    let maxI = 0;
    let minI = 0;
    for (let i = 1; i < y.length; i++) {
      if (y[i] > y[maxI]) maxI = i;
      if (y[i] < y[minI]) minI = i;
    }

    let growthMax = null;
    const growth = pick('利润增长率');
    if (growth) {
      let gi = -1;
      let gv = -Infinity;
      growth.data.forEach((v, i) => {
        if (v > gv) { gv = v; gi = i; }
      });
      if (gi >= 0) {
        growthMax = {
          at: xs[gi],
          growthRate: gv,
          gapToBreakEven: zeroCross.length ? __round4(xs[gi] - zeroCross[0]) : null,
        };
      }
    }

    const adSeries = series.find((s) => s.name && s.name.indexOf('广告') === 0) || null;
    const adCostCross = [];
    if (adSeries) {
      const ad = adSeries.data;
      for (let i = 1; i < Math.min(y.length, ad.length); i++) {
        const d0 = y[i - 1] - ad[i - 1];
        const d1 = y[i] - ad[i];
        if ((d0 < 0 && d1 >= 0) || (d0 >= 0 && d1 < 0)) {
          adCostCross.push(__round4(__interpolateZero(xs[i - 1], xs[i], d0, d1)));
        }
      }
    }

    const atBreakEven = {};
    if (zeroCross.length) {
      const idx = xs.findIndex((x) => x >= zeroCross[0]);
      for (const name of ['利润率', '成本利润率', '推广回报率']) {
        const s = pick(name);
        atBreakEven[name] = s && idx >= 0 ? s.data[idx] : null;
      }
    }

    return {
      zeroCross,
      profitableRanges: ranges,
      profitMax: { at: xs[maxI], profit: y[maxI] },
      profitMin: { at: xs[minI], profit: y[minI] },
      growthMax,
      adCostCross,
      atBreakEven: Object.keys(atBreakEven).length ? atBreakEven : null,
      seriesStats: series.map((s) => ({
        name: s.name,
        length: s.data.length,
        min: Math.min(...s.data),
        max: Math.max(...s.data),
      })),
    };
  }

  function __analyzeHeatmap(graph) {
    const cells = (graph.cells || [])
      .filter((c) => Array.isArray(c) && c.length >= 3)
      .map((c) => ({ x: Number(c[0]), y: Number(c[1]), profit: Number(c[2]) }));
    if (!cells.length) return { error: 'EMPTY_HEATMAP', message: '热力图没有单元格' };

    let best = cells[0];
    let worst = cells[0];
    for (const c of cells) {
      if (c.profit > best.profit) best = c;
      if (c.profit < worst.profit) worst = c;
    }
    const positive = cells.filter((c) => c.profit > 0);
    const xs = [...new Set(cells.map((c) => c.x))].sort((a, b) => a - b);
    const ys = [...new Set(cells.map((c) => c.y))].sort((a, b) => a - b);

    const byY = ys.map((yy) => {
      const row = cells.filter((c) => c.y === yy);
      const ok = row.filter((c) => c.profit > 0);
      let b = row[0];
      for (const c of row) if (c.profit > b.profit) b = c;
      return { y: yy, positiveCount: ok.length, bestX: b.x, maxProfit: b.profit };
    });
    const byX = xs.map((xx) => {
      const col = cells.filter((c) => c.x === xx);
      const ok = col.filter((c) => c.profit > 0);
      let b = col[0];
      for (const c of col) if (c.profit > b.profit) b = c;
      return { x: xx, positiveCount: ok.length, bestY: b.y, maxProfit: b.profit };
    });

    return {
      total: cells.length,
      positiveCount: positive.length,
      profitMax: best,
      profitMin: worst,
      positiveRange: positive.length
        ? {
            x: [Math.min(...positive.map((c) => c.x)), Math.max(...positive.map((c) => c.x))],
            y: [Math.min(...positive.map((c) => c.y)), Math.max(...positive.map((c) => c.y))],
          }
        : null,
      axes: { x: xs, y: ys },
      byY,
      byX,
      hint: positive.length ? null : '全区间都不盈利',
    };
  }

  async function __op_probe(options) {
    try {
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
    } catch (e) {
      return { ok: false, op: "probe", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  async function __op_state(options) {
    try {
    const OP = 'readState';
    const pre = await preflight(OP, 'workbench');
    if (pre) return pre;

    let d = window.__ecomplan.data || {};
    // ecomplanDebug 在 workbench 的 DOMContentLoaded 就会先 publish 一次空列表（ready=true），
    // 之后应用异步加载 IndexedDB 才把组列表填进来。这里等首屏组列表落定，避免读到假空。
    const settleStarted = Date.now();
    while ((!Array.isArray(d.groups) || d.groups.length === 0) && Date.now() - settleStarted < 2500) {
      await sleep(100);
      d = window.__ecomplan.data || {};
    }
    const warnings = [];
    let workspaceId = null;
    let workspaces = [];

    try {
      const dbs = await indexedDB.databases();
      const system = dbs.find((x) => x.name === 'profitSimulation_systemDB');
      if (system) {
        const db = await idbOpen(system.name);
        workspaces = await idbGetAll(db, 'workspaces');
        db.close();
      }
      const enabled = workspaces.find((w) => w.enabled === true);
      if (enabled) workspaceId = enabled.id;
      if (!workspaceId) {
        const userDbs = dbs.filter((x) => x.name && x.name !== 'profitSimulation_systemDB');
        if (userDbs.length) workspaceId = userDbs[userDbs.length - 1].name;
      }
      if (!workspaceId) warnings.push('找不到当前数据空间 id（IndexedDB 里没有 enabled 的数据空间）');
    } catch (e) {
      warnings.push('读取 IndexedDB workspaces 失败：' + (e && e.message ? e.message : e));
    }

    const workspace = workspaces.find((w) => w.id === workspaceId) || null;
    if (workspace && d.workspaceLabel && workspace.name !== d.workspaceLabel) {
      warnings.push('当前数据空间名称与 IDB 不一致：界面显示「' + d.workspaceLabel + '」，IDB 为「' + workspace.name + '」');
    }

    return pass(OP, {
      page: 'workbench',
      url: location.href,
      title: document.title,
      interfaceVersion: window.__ecomplan.version || null,
      workspaceId,
      workspaceName: workspace ? workspace.name : d.workspaceLabel || null,
      workspaceLabel: d.workspaceLabel || null,
      workspaces: workspaces.map((w) => ({
        id: w.id,
        name: w.name,
        description: w.description || '',
        enabled: w.enabled === true,
        updatedAt: w.updatedAt || null,
      })),
      groups: (d.groups || []).map((g) => ({ id: g.id, name: g.name, planCount: g.planCount })),
      activeGroupId: d.activeGroupId || null,
      activeGroupName: d.activeGroupName || null,
      plans: (d.plans || []).map((p) => ({ id: p.id, name: p.name })),
      urlTemplates: d.urlTemplate || {
        planParams: '/page/planParams/planParams.html?workspaceId={w}&groupId={g}&planId={p}',
        planReport: '/page/planReport/planReport.html?workspaceId={w}&groupId={g}&planId={p}',
      },
      warnings,
      hint: d.activeGroupId
        ? '可用 workspaceId + activeGroupId + plans[].id 拼参数页/报告页 URL'
        : '当前没有激活的方案组：先点一个组，或用 createGroup / selectGroup',
    });
    } catch (e) {
      return { ok: false, op: "readState", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  async function __op_params(options) {
    try {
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
    } catch (e) {
      return { ok: false, op: "readParams", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  async function __op_report(options) {
    try {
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
    } catch (e) {
      return { ok: false, op: "readReport", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  async function __op_graph(options) {
    try {
    const OP = 'readGraph';
    const OPTIONS = (typeof options !== 'undefined' && options) || {};
    const FULL = OPTIONS.detail === 'full';
    const api = window.__ecomplan;
    if (!api) return fail(OP, 'E_NOT_SITE', '找不到 window.__ecomplan：不是 ecomplan 站点页面', { url: location.href });

    const GRAPH_META = {
      planReportRoiGraph: { name: 'ROI 曲线', type: 'line', container: 'roi-graph-container-d3' },
      planReportSaleGraph: { name: '售价曲线', type: 'line', container: 'sale-graph-container-d3' },
      planReportVolumeGraph: { name: '单量曲线', type: 'line', container: 'volume-graph-container-d3' },
      planReportSaleVolumeGraph: { name: '售价 × 单量 热力图', type: 'heatmap', container: 'saleVolume-graph-container-d3' },
      planReportRoiSaleGraph: { name: 'ROI × 售价 热力图', type: 'heatmap', container: 'roiSale-graph-container-d3' },
      planReportRoiVolumeGraph: { name: 'ROI × 单量 热力图', type: 'heatmap', container: 'roiVolume-graph-container-d3' },
    };
    const meta = GRAPH_META[api.page];
    if (!meta) {
      return fail(OP, 'E_PAGE_MISMATCH', '当前页不是 6 张敏感性分析图之一：' + api.page, { page: api.page });
    }

    const pre = await preflight(OP, api.page);
    if (pre) return pre;

    const graph = window.__ecomplan.graph;
    if (!graph) {
      return fail(OP, 'E_NOT_READY', '页面 ready=true 但 __ecomplan.graph 还没有发布', { page: api.page });
    }

    let analysis = null;
    if (graph.type === 'line') {
      if (!Array.isArray(graph.x) || !Array.isArray(graph.series) || !graph.series.length) {
        return fail(OP, 'E_CONTRACT_DRIFT', '折线图 graph 结构不符：缺 x/series', { keys: Object.keys(graph) });
      }
      analysis = __analyzeLine(graph);
    } else if (graph.type === 'heatmap') {
      if (!Array.isArray(graph.x) || !Array.isArray(graph.y) || !Array.isArray(graph.cells)) {
        return fail(OP, 'E_CONTRACT_DRIFT', '热力图 graph 结构不符：缺 x/y/cells', { keys: Object.keys(graph) });
      }
      analysis = __analyzeHeatmap(graph);
    } else {
      return fail(OP, 'E_CONTRACT_DRIFT', '未知 graph.type：' + graph.type, { keys: Object.keys(graph) });
    }

    const data = {
      page: api.page,
      name: meta.name,
      graphType: graph.type,
      url: location.href,
      title: document.title,
      ids: api.ids || null,
      interfaceVersion: api.version || null,
      fingerprint: window.__ecomplan.graphFingerprint || null,
      scanInputs: graph.scanInputs || {},
      detail: FULL ? 'full' : 'summary',
      analysis,
      hint: FULL
        ? (graph.type === 'heatmap'
            ? 'analysis.byX / byY 给出每个切片的最优坐标；全量 cells 在 graph.cells。'
            : '保本点看 analysis.zeroCross / profitableRanges；不要用热力图算率。')
        : '默认 summary（不含原始 graph）。要完整 x/series/cells：graph({detail:"full"})。',
    };
    if (FULL) {
      data.graph = graph;
    } else {
      data.graphSummary = {
        type: graph.type,
        xLength: Array.isArray(graph.x) ? graph.x.length : 0,
        yLength: Array.isArray(graph.y) ? graph.y.length : null,
        seriesNames: Array.isArray(graph.series) ? graph.series.map((s) => s.name) : null,
        cellCount: Array.isArray(graph.cells) ? graph.cells.length : null,
      };
    }
    return pass(OP, data);
    } catch (e) {
      return { ok: false, op: "readGraph", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  async function __op_summary(options) {
    try {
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
    } catch (e) {
      return { ok: false, op: "readSummary", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  async function __op_compare(options) {
    try {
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
    } catch (e) {
      return { ok: false, op: "readCompare", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  async function __op_scan(options) {
    try {
    const OP = 'scanGraph';
    const OPTIONS = (typeof options !== 'undefined' && options) || {};
    const requested = OPTIONS.inputs || {};
    const maxPoints = Number(OPTIONS.maxPoints) > 0 ? Number(OPTIONS.maxPoints) : 2000;
    const timeoutMs = Number(OPTIONS.timeoutMs) > 0 ? Number(OPTIONS.timeoutMs) : 120000;
    const FULL = OPTIONS.detail === 'full';

    const api = window.__ecomplan;
    if (!api) return fail(OP, 'E_NOT_SITE', '找不到 window.__ecomplan：不是 ecomplan 站点页面', { url: location.href });

    const GRAPH_META = {
      planReportRoiGraph: { name: 'ROI 曲线', generateButton: 'roi-graph-generate-btn' },
      planReportSaleGraph: { name: '售价曲线', generateButton: 'sale-graph-generate-btn' },
      planReportVolumeGraph: { name: '单量曲线', generateButton: 'volume-graph-generate-btn' },
      planReportSaleVolumeGraph: { name: '售价 × 单量 热力图', generateButton: 'saleVolume-graph-generate-btn' },
      planReportRoiSaleGraph: { name: 'ROI × 售价 热力图', generateButton: 'roiSale-graph-generate-btn' },
      planReportRoiVolumeGraph: { name: 'ROI × 单量 热力图', generateButton: 'roiVolume-graph-generate-btn' },
    };
    const meta = GRAPH_META[api.page];
    if (!meta) return fail(OP, 'E_PAGE_MISMATCH', '当前页不是 6 张敏感性分析图之一：' + api.page, { page: api.page });

    const pre = await preflight(OP, api.page);
    if (pre) return pre;

    const before = {
      fingerprint: window.__ecomplan.graphFingerprint || null,
      publishedAt: window.__ecomplan.publishedAt || null,
    };
    const beforeScan = (window.__ecomplan.graph && window.__ecomplan.graph.scanInputs) || {};

    for (const id of Object.keys(requested)) {
      if (!document.getElementById(id)) {
        return fail(OP, 'E_UNKNOWN_INPUT', '本页没有这个输入框：' + id, { available: Object.keys(beforeScan) });
      }
    }

    const effective = (id) => {
      if (Object.prototype.hasOwnProperty.call(requested, id)) return requested[id];
      const fromGraph = beforeScan[id];
      if (fromGraph !== undefined) return fromGraph;
      const el = document.getElementById(id);
      return el ? el.value : null;
    };

    const axisCount = (prefix) => {
      const s = Number(effective(prefix + '-start'));
      const st = Number(effective(prefix + '-step'));
      const e = Number(effective(prefix + '-end'));
      if (!Number.isFinite(s) || !Number.isFinite(st) || !Number.isFinite(e) || !(st > 0) || !(e > s)) return null;
      return Math.floor((e - s) / st) + 1;
    };
    const axes = ['roi-graph', 'sale-graph', 'volume-graph'].filter((p) => axisCount(p) !== null);
    const points = axes.length ? axes.reduce((acc, p) => acc * axisCount(p), 1) : null;
    if (points !== null && points > maxPoints) {
      return fail(OP, 'E_SCAN_TOO_LARGE', '预估 ' + points + ' 个点，超过上限 ' + maxPoints + '；把步长调大或区间缩小', { points, maxPoints });
    }

    const graphView = (g) => {
      const view = {
        page: api.page,
        name: meta.name,
        graphType: g.type,
        detail: FULL ? 'full' : 'summary',
        analysis: g.type === 'line' ? __analyzeLine(g) : __analyzeHeatmap(g),
      };
      if (FULL) {
        view.graph = g;
      } else {
        view.graphSummary = {
          type: g.type,
          xLength: Array.isArray(g.x) ? g.x.length : 0,
          yLength: Array.isArray(g.y) ? g.y.length : null,
          seriesNames: Array.isArray(g.series) ? g.series.map((s) => s.name) : null,
          cellCount: Array.isArray(g.cells) ? g.cells.length : null,
        };
      }
      return view;
    };

    const changed = Object.keys(requested).some((id) => String(requested[id]) !== String(beforeScan[id]));
    if (!changed) {
      return pass(OP, {
        ...graphView(window.__ecomplan.graph),
        unchanged: true,
        points,
        fingerprint: before.fingerprint,
        scanInputs: beforeScan,
        hint: 'OPTIONS.inputs 与当前扫描框一致，没有重新点击生成。',
      });
    }

    for (const [id, value] of Object.entries(requested)) {
      const el = document.getElementById(id);
      el.focus();
      el.value = String(value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.blur();
    }

    const btn = document.getElementById(meta.generateButton);
    if (!btn) return fail(OP, 'E_CONTRACT_DRIFT', '找不到生成按钮 #' + meta.generateButton, { page: api.page });
    btn.click();

    const started = Date.now();
    let done = false;
    let siteError = null;
    while (Date.now() - started < timeoutMs) {
      await sleep(400);
      const cur = window.__ecomplan;
      if (!cur) break;
      if (cur.error) { siteError = String(cur.error); break; }
      if (cur.ready && (cur.graphFingerprint !== before.fingerprint || cur.publishedAt !== before.publishedAt)) {
        done = true;
        break;
      }
    }

    const toasts = [...document.querySelectorAll('.toast, .toast-body')]
      .map((t) => clean(t.innerText))
      .filter(Boolean);
    const effectiveInputs = (window.__ecomplan.graph && window.__ecomplan.graph.scanInputs) || {};
    const clamped = {};
    for (const [id, asked] of Object.entries(requested)) {
      if (String(effectiveInputs[id]) !== String(asked)) clamped[id] = { asked, applied: effectiveInputs[id] };
    }

    if (!done) {
      return fail(OP, siteError ? 'E_VALIDATION' : 'E_SCAN_TIMEOUT',
        siteError ? '站点拒绝了这次扫描：' + siteError : '等待新图超时（' + timeoutMs + 'ms）',
        { waitedMs: Date.now() - started, siteError, points, toasts, effectiveInputs, clamped });
    }

    return pass(OP, {
      ...graphView(window.__ecomplan.graph),
      unchanged: false,
      points,
      waitedMs: Date.now() - started,
      requested,
      effectiveInputs,
      clamped,
      toasts,
      fingerprint: window.__ecomplan.graphFingerprint || null,
    });
    } catch (e) {
      return { ok: false, op: "scanGraph", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  async function __op_act(options) {
    try {
    // 写操作分发器：window.__ec.act({action, args})。
    // 每个动作都会在返回前回读 DOM / __ecomplan，失败时不会假报成功。
    const CALL = (typeof options !== 'undefined' && options) || {};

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
    } catch (e) {
      return { ok: false, op: "act", at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
    }
  }

  window.__ec = {
    probe: __op_probe,
    state: __op_state,
    params: __op_params,
    report: __op_report,
    graph: __op_graph,
    summary: __op_summary,
    compare: __op_compare,
    scan: __op_scan,
    act: __op_act,
  };
  return window.__ec;
})();
