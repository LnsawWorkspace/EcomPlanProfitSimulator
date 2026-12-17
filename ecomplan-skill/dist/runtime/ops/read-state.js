// op: readState · pass the whole file to browser_evaluate.function
async () => {
  const OP = 'readState';
  try {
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
    return { ok: false, op: OP, at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
  }
}
