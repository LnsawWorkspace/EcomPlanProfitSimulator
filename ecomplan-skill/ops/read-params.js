// 读取参数页当前「已保存」的全部参数（只读）。
// 用法：在 planParams.html 用 browser_evaluate 执行本文件全部内容。
// 注意：读的是页面上的值（= 已保存的值）。若页面刚被改过但没保存，读到的就是改后的值，别当成已落库。
async () => {
  // 页面数据是 IndexedDB 异步加载的，先等一小会儿再读（避免读到空值）
  await new Promise((r) => setTimeout(r, 400));
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const val = (id) => {
    const el = document.getElementById(id);
    if (!el) return null;
    if (el.type === 'radio' || el.type === 'checkbox') return el.checked ? el.value || true : false;
    return el.value;
  };
  const rowText = (tableId) => {
    const t = document.getElementById(tableId);
    if (!t) return null;
    return [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].slice(0, -1).map((td) => clean(td.innerText)));
  };

  return {
    url: location.href,
    ids: {
      workspaceId: new URLSearchParams(location.search).get('workspaceId'),
      groupId: new URLSearchParams(location.search).get('groupId'),
      planId: new URLSearchParams(location.search).get('planId'),
    },
    pageOk: /方案参数/.test(document.querySelector('h1')?.innerText || '') || !!document.getElementById('sale_price'),
    sale: {
      salePrice: val('sale_price'),
      payOrderQuantity: val('sale_Number'),
      method: document.getElementById('sale_method_fair')?.checked ? 'fair' : 'cost',
      refundBefPer: val('refund_bef_per'),
      refundIngPer: val('refund_ing_per'),
      refundAftPer: val('refund_aft_per'),
    },
    advertising: {
      name: val('advertising_name'),
      roi: val('advertising_roi'),
      inputRate: val('advertising_rate'),
      refundBefRec: val('advertising_refund_bef_rec'),
      refundIngRec: val('advertising_refund_ing_rec'),
      refundAftRec: val('advertising_refund_aft_rec'),
    },
    goods: rowText('goodsTable'),
    gifts: rowText('giftTable'),
    expensePerOrder: rowText('expensePerOrderTable'),
    expenseMNPerOrder: rowText('expenseMNPerOrderTable'),
    expenseFixed: rowText('expenseFixedTable'),
    rowCounts: {
      goods: document.querySelectorAll('#goodsTable tbody tr').length,
      gifts: document.querySelectorAll('#giftTable tbody tr').length,
      expensePerOrder: document.querySelectorAll('#expensePerOrderTable tbody tr').length,
      expenseMNPerOrder: document.querySelectorAll('#expenseMNPerOrderTable tbody tr').length,
      expenseFixed: document.querySelectorAll('#expenseFixedTable tbody tr').length,
    },
    toast: [...document.querySelectorAll('.toast, .toast-body, .alert')].map((t) => clean(t.innerText)).filter(Boolean),
  };
}
