// 批量填写参数页的「扁平字段」（目标 / 推广 两组），支持单选框与下拉。
// 用法：改下面的 CONFIG，用 browser_evaluate 执行本文件全部内容。
// 铁律：只填用户明确给过的数。没有的数不要写（留空 > 编一个数）。
() => {
  const CONFIG = {
    // —— 目标（% 按页面填，例如 4 表示 4%）——
    sale_price: '',        // 售价（元）
    sale_Number: '',       // 目标单量（整数）
    sale_method: '',       // 'cost' 成本分摊法 / 'fair' 公允分摊法 / '' 不动
    refund_bef_per: '',    // 售前退款率 %
    refund_ing_per: '',    // 售中退款率 %
    refund_aft_per: '',    // 售后退款率 %
    // —— 推广 ——
    advertising_name: '',  // 推广名称（填了才会出推广相关指标）
    advertising_roi: '',   // ROI = GMV / 推广成本
    advertising_rate: '',  // 推广税率 %
    advertising_refund_bef_rec: '',
    advertising_refund_ing_rec: '',
    advertising_refund_aft_rec: '',
  };

  const filled = [];
  const skipped = [];
  const missing = [];

  const fire = (el) => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  };

  for (const [key, value] of Object.entries(CONFIG)) {
    if (value === '' || value === null || value === undefined) { skipped.push(key); continue; }

    // 单选：sale_method
    if (key === 'sale_method') {
      const id = value === 'fair' ? 'sale_method_fair' : 'sale_method_cost';
      const el = document.getElementById(id);
      if (!el) { missing.push(key); continue; }
      el.click();
      filled.push({ key, value: el.checked });
      continue;
    }

    const el = document.getElementById(key);
    if (!el) { missing.push(key); continue; }
    el.focus();
    el.value = String(value);
    fire(el);
    el.blur();
    filled.push({ key, value: el.value });
  }

  return { filled, skipped, missing };
}
