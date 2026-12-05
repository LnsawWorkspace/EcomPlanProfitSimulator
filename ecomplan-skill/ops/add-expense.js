// 在参数页新增（或修改）一条支出：每单 / 部分订单 / 固定。走页面模态框。
// 用法：改 CONFIG，用 browser_evaluate 执行本文件全部内容。
// 校验：① 百分比必须选来源字段（各模块可用选项不同）；② 部分订单支出必须有订单比例。
//       任一不满足就**不提交**，避免造出"金额恒为 0"的行（系统不会报错）。
async () => {
  const CONFIG = {
    group: 'perOrder',      // 'perOrder' | 'mnPerOrder' | 'fixed'
    rowIndex: null,         // null=新增；N=修改第 N 行
    name: '',
    type: 'money',          // 'money' 固定金额 / 'percent' 百分比
    money: null,
    percent: null,
    inputRate: 6,
    base: '-',              // 来源字段；见下方 VALID_BASE
    withTax: true,          // 仅 perOrder/mnPerOrder：百分比基数含税/不含税
    orderPer: null,         // 仅 mnPerOrder：订单比例 %（必填）
    refundPer: { bef: 0, ing: 0, aft: 0 },  // 仅 mnPerOrder：行内三段退款率 %
    rec: { bef: 0, ing: 0, aft: 0 },        // 三段回收率 %
  };

  const GROUPS = {
    perOrder: { prefix: 'expensePerOrder', modal: '#paramsModal_ExpensePerOrder', submit: 'addexpensePerOrderBtn', table: 'expensePerOrderTable' },
    mnPerOrder: { prefix: 'expenseMNPerOrder', modal: '#paramsModal_ExpenseMNPerOrder', submit: 'addexpenseMNPerOrderBtn', table: 'expenseMNPerOrderTable' },
    fixed: { prefix: 'expenseFixed', modal: '#paramsModal_ExpenseFixed', submit: 'addexpenseFixedBtn', table: 'expenseFixedTable' },
  };
  // 源码里各模块的「来源字段」可选项（固定支出没有"售价"）
  const VALID_BASE = {
    perOrder: ['-', '售价'],
    mnPerOrder: ['-', '售价'],
    fixed: ['-', '付款金额', '销售金额', '收入', '利润'],
  };

  const g = GROUPS[CONFIG.group];
  if (!g) return { ok: false, reason: '未知 group：' + CONFIG.group };
  if (!CONFIG.name || String(CONFIG.name).trim() === '') return { ok: false, reason: '支出名称为空' };
  if (CONFIG.type === 'percent') {
    if (!VALID_BASE[CONFIG.group].includes(CONFIG.base)) {
      return { ok: false, reason: '「' + CONFIG.group + '」的百分比支出必须选来源字段：' + VALID_BASE[CONFIG.group].filter((b) => b !== '-').join('/') + '（当前 base=' + CONFIG.base + '）' };
    }
  }
  if (CONFIG.group === 'mnPerOrder' && (CONFIG.orderPer === null || CONFIG.orderPer === undefined || Number(CONFIG.orderPer) <= 0)) {
    return { ok: false, reason: '部分订单支出必须给 orderPer（订单比例），否则金额恒为 0' };
  }

  const fire = (el) => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
  };
  const setVal = (id, v) => {
    if (v === null || v === undefined || v === '') return 'skip';
    const el = document.getElementById(id);
    if (!el) return 'missing:' + id;
    el.focus(); el.value = String(v); fire(el); el.blur();
    return el.value;
  };

  const beforeCount = document.querySelectorAll('#' + g.table + ' tbody tr').length;

  if (CONFIG.rowIndex !== null && CONFIG.rowIndex !== undefined) {
    const btn = document.querySelectorAll('#' + g.table + ' tbody tr .modify')[CONFIG.rowIndex];
    if (!btn) return { ok: false, reason: 'rowIndex 越界' };
    btn.click();
  } else {
    document.querySelector('button[data-bs-target="' + g.modal + '"]')?.click();
  }
  await new Promise((r) => setTimeout(r, 300));

  const out = { group: CONFIG.group };

  // 第一步：类型与来源字段（来源字段选项在模态框打开后才异步填充，必须等）
  const clickRadio = (id) => { const el = document.getElementById(id); if (!el) return 'missing'; el.click(); return el.checked; };
  out.costType = clickRadio(CONFIG.type === 'percent' ? g.prefix + '-cost_type_percent' : g.prefix + '-cost_type_money');
  if (g.prefix !== 'expenseFixed') {
    out.withTax = clickRadio(CONFIG.withTax ? g.prefix + '-with_tax' : g.prefix + '-no_tax');
  }
  if (CONFIG.type === 'percent') {
    let opts = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 1500) {
      const sel = document.getElementById(g.prefix + '-base');
      opts = sel ? [...sel.options].map((o) => o.value) : [];
      if (opts.includes(CONFIG.base)) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    out.baseOptions = opts;
    if (!opts.includes(CONFIG.base)) return { ok: false, reason: '来源字段选项没出现或没有该值（baseOptions=' + opts.join('/') + '）', out };
    const sel = document.getElementById(g.prefix + '-base');
    sel.value = CONFIG.base;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    out.base = CONFIG.base;
  }

  // 第二步：数值
  out.name = setVal(g.prefix + '-name', CONFIG.name);
  out.value = setVal(g.prefix + '-value', CONFIG.type === 'percent' ? CONFIG.percent : CONFIG.money);
  out.inputRate = setVal(g.prefix + '-input_rate', CONFIG.inputRate);
  if (CONFIG.group === 'mnPerOrder') {
    out.orderPer = setVal('expenseMNPerOrder-order_per', CONFIG.orderPer);
    out.refundPer = {
      bef: setVal('expenseMNPerOrder-refund_bef_per', CONFIG.refundPer.bef),
      ing: setVal('expenseMNPerOrder-refund_ing_per', CONFIG.refundPer.ing),
      aft: setVal('expenseMNPerOrder-refund_aft_per', CONFIG.refundPer.aft),
    };
  }
  if (CONFIG.group !== 'fixed') {
    out.rec = {
      bef: setVal(g.prefix + '-refund_bef_rec', CONFIG.rec.bef),
      ing: setVal(g.prefix + '-refund_ing_rec', CONFIG.rec.ing),
      aft: setVal(g.prefix + '-refund_aft_rec', CONFIG.rec.aft),
    };
  }

  // 第三步：提交 + 核对
  const submit = document.getElementById(g.submit);
  if (!submit) return { ok: false, reason: '找不到提交按钮 #' + g.submit, out };
  submit.click();
  await new Promise((r) => setTimeout(r, 300));

  const afterCount = document.querySelectorAll('#' + g.table + ' tbody tr').length;
  const toasts = [...document.querySelectorAll('.toast, .toast-body')].map((t) => (t.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const ok = CONFIG.rowIndex == null ? afterCount > beforeCount : afterCount === beforeCount;

  return {
    ok,
    addedRows: afterCount - beforeCount,
    rowCount: afterCount,
    toasts,
    out,
    rows: [...document.querySelectorAll('#' + g.table + ' tbody tr')].map((tr) => [...tr.querySelectorAll('td')].slice(0, -1).map((td) => td.innerText.replace(/\s+/g, ' ').trim())),
    hint: ok ? null : '行数没有按预期变化：看 toasts，不要当成成功',
  };
}
