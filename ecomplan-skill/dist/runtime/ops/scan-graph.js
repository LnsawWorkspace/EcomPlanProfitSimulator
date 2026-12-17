// op: scanGraph · pass the whole file to browser_evaluate.function
async () => {
  const OP = 'scanGraph';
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
    // 改当前图页的扫描区间并点「重新生成」。不落库，只影响本次图。
    // 用法：改 CONFIG.inputs 后整段传给 browser_evaluate（文件首行是 async () => {）。
    const CONFIG = {
      inputs: {},
      maxPoints: 2000,
      timeoutMs: 120000,
    };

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

    const requested = CONFIG.inputs || {};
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
    if (points !== null && points > CONFIG.maxPoints) {
      return fail(OP, 'E_SCAN_TOO_LARGE', '预估 ' + points + ' 个点，超过上限 ' + CONFIG.maxPoints + '；把步长调大或区间缩小', { points, maxPoints: CONFIG.maxPoints });
    }

    const changed = Object.keys(requested).some((id) => String(requested[id]) !== String(beforeScan[id]));
    if (!changed) {
      return pass(OP, {
        page: api.page,
        name: meta.name,
        graphType: window.__ecomplan.graph.type,
        unchanged: true,
        points,
        fingerprint: before.fingerprint,
        scanInputs: beforeScan,
        graph: window.__ecomplan.graph,
        analysis: window.__ecomplan.graph.type === 'line'
          ? __analyzeLine(window.__ecomplan.graph)
          : __analyzeHeatmap(window.__ecomplan.graph),
        hint: 'CONFIG.inputs 与当前扫描框一致，没有重新点击生成。',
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
    while (Date.now() - started < CONFIG.timeoutMs) {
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
        siteError ? '站点拒绝了这次扫描：' + siteError : '等待新图超时（' + CONFIG.timeoutMs + 'ms）',
        { waitedMs: Date.now() - started, siteError, points, toasts, effectiveInputs, clamped });
    }

    const graph = window.__ecomplan.graph;
    return pass(OP, {
      page: api.page,
      name: meta.name,
      graphType: graph.type,
      unchanged: false,
      points,
      waitedMs: Date.now() - started,
      requested,
      effectiveInputs,
      clamped,
      toasts,
      fingerprint: window.__ecomplan.graphFingerprint || null,
      graph,
      analysis: graph.type === 'line' ? __analyzeLine(graph) : __analyzeHeatmap(graph),
    });
  } catch (e) {
    return { ok: false, op: OP, at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
  }
}
