// op: act · pass the whole file to browser_evaluate.function
async () => {
  const OP = 'act';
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
    // 写操作分发器。只改 CALL.action / CALL.args，然后整段传给 browser_evaluate。
    // 每个动作都会在返回前回读 DOM / __ecomplan，失败时不会假报成功。
    const CALL = {
      action: 'selectGroup',
      args: {},
    };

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
    return { ok: false, op: OP, at: new Date().toISOString(), error: { code: 'E_UNEXPECTED', message: String((e && e.message) || e), detail: null } };
  }
}
