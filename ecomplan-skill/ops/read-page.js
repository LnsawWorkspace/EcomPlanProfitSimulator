// 读「站点自述状态」：优先用 window.__ecomplan（新版站点），否则给出降级提示。
// 用法：在任一站点页面用 browser_evaluate 执行本文件全部内容。
// ⚠ 注意 data 的形状：新版发布的是 toSerializable() DTO（金额/比率是 {value,precision,options} 嵌套对象），
//    不是扁平数字；要直接用的数字优先取本脚本返回的 flatMetrics（从 DOM 指标卡解析）。
() => {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const toNumber = (s) => {
    if (s == null) return null;
    const t = String(s).replace(/[,¥%\s]/g, '');
    if (t === '' || t === '--') return null;
    const n = Number(t);
    return Number.isNaN(n) ? null : n;
  };

  // 报告页指标卡（id → 语义名），扁平数字从这里取
  const IDS = {
    totalOrderCount: '付款单量', totalValidOrderCount: '有效单量', totalGMV: '付款金额', totalSaleAmount: '销售额',
    totalRevenue: '收入', totalAdvertisingMoney: '广告费', totalCost: '总成本', totalProfit: '利润',
    totalROI_Advertising: '推广回报率', totalROI_Business: '成本利润率', totalProfit_Per: '利润率',
    totalRefundCost: '成本损失', totalRefundProfit: '利润损失', ext_roi: 'ROI', ext_jroi: '净ROI',
    ext_proi: '广告收入占比', ext_roi_15: '15调增', ext_roi_30: '30调增',
  };
  const flatMetrics = {};
  for (const [id, name] of Object.entries(IDS)) {
    const el = document.getElementById(id);
    if (!el) continue;
    flatMetrics[name] = { text: clean(el.innerText), value: toNumber(el.innerText) };
  }

  const api = window.__ecomplan;
  if (api) {
    return {
      hasInterface: true,
      version: api.version,
      page: api.page,
      ids: api.ids,
      domReady: !!api.domReady,
      ready: !!api.ready,
      error: api.error || null,
      data: api.data === undefined ? null : api.data,
      dataShape: 'nested DTO（{value,precision,options}）；要扁平数字用 flatMetrics 或 ops/read-report.js',
      graph: api.graph === undefined ? null : api.graph,
      flatMetrics: Object.keys(flatMetrics).length ? flatMetrics : null,
      publishedAt: api.publishedAt || null,
    };
  }

  return {
    hasInterface: false,
    url: location.href,
    pageTitle: document.title,
    flatMetrics: Object.keys(flatMetrics).length ? flatMetrics : null,
    hint: '本站点未提供 window.__ecomplan（旧版或尚未部署升级）：按页面改用 ops/read-state.js / read-params.js / read-report.js / read-graph.js；旧版差异见 SKILL.md 的「版本兼容」表',
  };
}
