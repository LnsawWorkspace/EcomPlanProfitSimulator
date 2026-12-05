// 读取方案报告页：18 个指标 + 明细表 + 图表可用性 + 补税参考。只读。
// 用法：在 planReport.html 用 browser_evaluate 执行本文件全部内容。
// 兼容新旧版：按 DOM id 取值（不依赖指标显示名），并轮询等到报告算完。
async () => {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const toNumber = (s) => {
    if (s == null) return null;
    const t = String(s).replace(/[,¥%\s]/g, '');
    if (t === '' || t === '--') return null;
    const n = Number(t);
    return Number.isNaN(n) ? null : n;
  };

  // id → 语义名（显示名从页面读，避免新旧版指标名不同导致错位）
  const IDS = {
    totalOrderCount: '付款单量',
    totalValidOrderCount: '有效单量',
    totalGMV: '付款金额',
    totalSaleAmount: '销售额',
    totalRevenue: '收入',
    totalAdvertisingMoney: '广告费',
    totalCost: '总成本',
    totalProfit: '利润',
    totalROI_Advertising: '推广回报率',
    totalROI_Business: '成本利润率',
    totalProfit_Per: '利润率',
    totalRefundCost: '成本损失',
    totalRefundProfit: '利润损失',
    ext_roi: 'ROI',
    ext_jroi: '净ROI',
    ext_proi: '广告收入占比',
    ext_roi_15: '15调增',
    ext_roi_30: '30调增',
  };

  const errorText = ['方案或方案参数不存在', '方案参数页面初始化失败', '方案报告页面初始化失败'];
  const bodyText = () => clean(document.body.innerText || '').slice(0, 200);

  // 等报告算完：主指标有值（非 --）或超时；页面报错立即返回
  const started = Date.now();
  while (Date.now() - started < 15000) {
    const err = errorText.find((t) => (document.body.innerText || '').includes(t));
    if (err) return { pageReady: false, error: err, bodyText: bodyText() };
    const v = clean(document.getElementById('totalOrderCount')?.innerText);
    const p = clean(document.getElementById('totalProfit')?.innerText);
    if (v && v !== '--' && p && p !== '--') break;
    await new Promise((r) => setTimeout(r, 250));
  }

  const metrics = {};
  const missing = [];
  for (const [id, name] of Object.entries(IDS)) {
    const el = document.getElementById(id);
    if (!el) { missing.push(name); continue; }
    const text = clean(el.innerText);
    // 指标卡结构：stat-value 后面紧跟 stat-label（有的版本用兄弟节点）
    const labelEl = el.nextElementSibling && el.nextElementSibling.classList.contains('stat-label')
      ? el.nextElementSibling
      : el.parentElement?.querySelector('.stat-label');
    metrics[name] = {
      text,
      value: toNumber(text),
      labelOnPage: clean(labelEl?.innerText) || null,
    };
  }

  const values = Object.fromEntries(Object.entries(metrics).map(([name, m]) => [name, m.value]));

  const readTable = (tbodyId) => {
    const tb = document.getElementById(tbodyId);
    if (!tb) return null;
    const tableEl = tb.closest('table');
    return {
      headers: tableEl ? [...tableEl.querySelectorAll('thead th')].map((th) => clean(th.innerText)) : [],
      rows: [...tb.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td,th')].map((td) => clean(td.innerText))),
    };
  };

  const charts = {
    waterfall: !!document.getElementById('revenueAndCostWaterfallChart'),
    costStructure: !!(window.echarts && document.getElementById('costStructureChart') && window.echarts.getInstanceByDom(document.getElementById('costStructureChart'))),
    refundCostStructure: !!(window.echarts && document.getElementById('refundCostStructureChart') && window.echarts.getInstanceByDom(document.getElementById('refundCostStructureChart'))),
  };

  const profit = values.totalProfit;
  const revenue = values.totalRevenue;
  const cost = values.totalCost;
  const checks = {
    profitIdentity: (revenue != null && cost != null && profit != null)
      ? { ok: Math.abs(revenue - cost - profit) < 0.02, diff: Number((revenue - cost - profit).toFixed(4)) }
      : null,
  };

  const tables = {
    goods: readTable('Report_Container_Goods'),
    gift: readTable('Report_Container_Gift'),
    expense: readTable('Report_Container_Expense'),
    revenueLegacy: readTable('Report_Container_Revenue'), // 旧版有这个恒空表；新版已移除，返回 null
  };

  const extraTax = {
    extraTax15: clean(document.getElementById('extraTax_15')?.innerText) || null,
    extraTax30: clean(document.getElementById('extraTax_30')?.innerText) || null,
  };

  const emptyCards = Object.entries(metrics).filter(([, m]) => m.text === '--').map(([name]) => name);

  return {
    pageReady: true,
    waitedMs: Date.now() - started,
    metrics,
    emptyCards,
    missingCards: missing,
    checks,
    tables,
    charts,
    extraTax,
    hint: {
      emptyCards: emptyCards.length ? '这些卡是 --：可能没配广告、或页面刚算完；不要解读为 0' : null,
      tables: '新版只有 3 张表（商品/赠品/运营成本）；旧版的「收入明细」恒空，已移除',
    },
  };
}
