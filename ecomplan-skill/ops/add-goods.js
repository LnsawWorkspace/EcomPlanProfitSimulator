// 在参数页新增（或修改）一条商品。走「新增商品」模态框，等价于人工操作。
// 用法：改 CONFIG，用 browser_evaluate 执行本文件全部内容。
// 关键：站点的「含税成本」与「不含税成本」按**销项税率**互算（商品行用销项税率，不是进项）。
//       所以这里优先用 outputRate（没填才回落 inputRate）来换算，避免与页面加行结果不一致。
async () => {
  const CONFIG = {
    rowIndex: null,       // null=新增；N=修改第 N 行（从 0 开始）
    name: '',
    num: 1,               // 件数
    costIncTax: null,     // 含税成本（元）；与 costExcTax 二选一
    costExcTax: null,     // 不含税成本（元）
    inputRate: 13,        // 进项税率 %
    outputRate: null,     // 销项税率 %；留空跟随进项
    fairValue: null,      // 公允价值（不含税），视同销售/公允分摊时用
    refundBefRec: 100,
    refundIngRec: 100,
    refundAftRec: 100,
  };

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

  if (!CONFIG.name || String(CONFIG.name).trim() === '') {
    return { ok: false, reason: '商品名称为空：站点会拒绝加行（但可能不报错），先给名称' };
  }

  const beforeCount = document.querySelectorAll('#goodsContainer tr').length;

  if (CONFIG.rowIndex !== null && CONFIG.rowIndex !== undefined) {
    const btn = document.querySelectorAll('#goodsTable tbody tr .modify')[CONFIG.rowIndex];
    if (!btn) return { ok: false, reason: 'rowIndex 越界：goodsTable 没有第 ' + CONFIG.rowIndex + ' 行' };
    btn.click();
  } else {
    document.querySelector('button[data-bs-target="#paramsModal_Goods"]')?.click();
  }
  await new Promise((r) => setTimeout(r, 300));

  // 商品行成本换算用销项税率（页面加行就是拿销项税率算的）
  const rate = Number(CONFIG.outputRate != null ? CONFIG.outputRate : (CONFIG.inputRate ?? 13));
  const inc = CONFIG.costIncTax != null ? Number(CONFIG.costIncTax)
    : (CONFIG.costExcTax != null ? Number(CONFIG.costExcTax) * (1 + rate / 100) : null);
  const exc = CONFIG.costExcTax != null ? Number(CONFIG.costExcTax)
    : (inc != null ? inc / (1 + rate / 100) : null);

  const result = {
    name: setVal('goods-name', CONFIG.name),
    num: setVal('goods-num', CONFIG.num),
    inputRate: setVal('goods-input_rate', CONFIG.inputRate),
    outputRate: setVal('goods-output_rate', CONFIG.outputRate),
    costIncTax: inc == null ? 'skip' : setVal('goods-cost_withtax', inc.toFixed(4)),
    costExcTax: exc == null ? 'skip' : setVal('goods-cost_notax', exc.toFixed(4)),
    fairValue: setVal('goods-fair_value', CONFIG.fairValue),
    refundBefRec: setVal('goods-refund_bef_rec', CONFIG.refundBefRec),
    refundIngRec: setVal('goods-refund_ing_rec', CONFIG.refundIngRec),
    refundAftRec: setVal('goods-refund_aft_rec', CONFIG.refundAftRec),
  };

  const submit = document.getElementById('addGoodsBtn');
  if (!submit) return { ok: false, reason: '找不到 #addGoodsBtn', result };
  submit.click();
  await new Promise((r) => setTimeout(r, 300));

  const afterCount = document.querySelectorAll('#goodsContainer tr').length;
  const toasts = [...document.querySelectorAll('.toast, .toast-body')].map((t) => (t.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const added = CONFIG.rowIndex == null ? afterCount > beforeCount : afterCount === beforeCount;

  return {
    ok: added,
    addedRows: afterCount - beforeCount,
    rowCount: afterCount,
    toasts,
    result,
    rows: [...document.querySelectorAll('#goodsContainer tr')].map((tr) => [...tr.querySelectorAll('td')].slice(0, -1).map((td) => td.innerText.replace(/\s+/g, ' ').trim())),
    dataIndex: [...document.querySelectorAll('#goodsContainer tr')].map((tr) => tr.dataset.rowIndex || null),
    hint: added ? null : '行数没有按预期变化：看 toasts（可能名称重复/校验失败），不要当成成功',
  };
}
