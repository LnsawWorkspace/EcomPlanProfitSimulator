/**
 * 赠品表：新增 / 编辑 / 删除 / 载入。
 * 只依赖 deps 窄接口，拿不到 PlanParamsManager 实例与其私有成员；本表状态留在模块内。
 * 相对路径基准：本文件在 page/planParams/js/forms/，引仓库根依赖须四层 ../../../../。
 */
import Money from '../../../../infrastructure/Money.js';
import Integer from '../../../../infrastructure/Integer.js';
import Percentage from '../../../../infrastructure/Percentage.js';

export class GiftTable {
    #deps;
    #editingRow = null;
    #giftCounter = 0;

    constructor(deps) {
        this.#deps = deps;
    }

    /** 关闭弹窗后清掉"正在编辑的行"（原 Gift.editingRow = null） */
    reset() {
        this.#editingRow = null;
    }

    addRow() {
        const deps = this.#deps;
        //获取数据
        let 礼品名称 = document.getElementById("gift-name").value;
        if (!礼品名称 || 礼品名称.trim() === '') { deps.toast('error', "礼品名称不能为空"); return; }
        // 原始输入
        const rawNum = document.getElementById("gift-num").value;
        const rawPurchaseAmount = document.getElementById("gift-purchase_amount").value;
        const rawPurchaseQuantity = document.getElementById("gift-purchase_quantity").value;
        const rawCostWithTax = document.getElementById("gift-cost_withtax").value;
        const rawCostNoTax = document.getElementById("gift-cost_notax").value;
        const rawInputRate = document.getElementById("gift-input_rate").value;
        const rawOutputRate = document.getElementById("gift-output_rate").value;
        const rawFairValue = document.getElementById("gift-fair_value").value;
        const rawRefundBef = document.getElementById("gift-refund_bef_rec").value;
        const rawRefundIng = document.getElementById("gift-refund_ing_rec").value;
        const rawRefundAft = document.getElementById("gift-refund_aft_rec").value;

        // t73：负数成本不能"先钳成 0 再入表"——黑名单成本字段被标红时阻止该行
        for (const costId of ['gift-cost_withtax', 'gift-cost_notax', 'gift-purchase_amount', 'gift-fair_value']) {
            const costEl = document.getElementById(costId);
            if (!costEl) continue;
            if (costEl.getAttribute('aria-invalid') === 'true' || String(costEl.value ?? '').includes('-')) {
                deps.setNumericFieldError(costEl, '该字段不允许负数');
                costEl.focus();
                return;
            }
        }

        // 行级校验（赠品数量≥1 整数、回收率 0–100）
        if (!deps.validateRowInputs([
            { id: 'gift-num', integer: true, min: 1, message: '赠品数量必须是 ≥1 的整数' },
            { id: 'gift-refund_bef_rec', min: 0, max: 100, optional: true, message: '售前回收率必须在 0–100% 之间' },
            { id: 'gift-refund_ing_rec', min: 0, max: 100, optional: true, message: '售中回收率必须在 0–100% 之间' },
            { id: 'gift-refund_aft_rec', min: 0, max: 100, optional: true, message: '售后回收率必须在 0–100% 之间' },
        ])) return;
        const rawSubjectType = document.getElementById("gift-deemedSale").checked ? "视同销售" : "销售费用";

        // 格式化后的展示值
        let 礼品数量 = deps.numFmt(rawNum);
        let 含税成本 = new Money(rawCostWithTax || 0, 4);
        let 不含税成本 = new Money(rawCostNoTax || 0, 4);
        let 进项税率 = deps.pctFmt(rawInputRate);
        let 销项税率 = deps.pctFmt((rawOutputRate === undefined || rawOutputRate === null || rawOutputRate === '') ? rawInputRate : rawOutputRate);
        let 公允价值 = new Money(rawFairValue || 0, 4);
        let 售前回收 = deps.pctFmt(rawRefundBef);
        let 售中回收 = deps.pctFmt(rawRefundIng);
        let 售后回收 = deps.pctFmt(rawRefundAft);
        let 科目类型 = rawSubjectType;

        const subjectColor = 科目类型 === "视同销售" ? 'u-danger' : 'u-success';

        let 采购金额 = new Money(rawPurchaseAmount || 0, 4);
        let 采购数量 = new Integer(rawPurchaseQuantity || 0, 4);
        if (采购金额.greaterThan(Money.ZERO) && 采购数量.greaterThan(Integer.ZERO)) {
            含税成本 = 采购金额.dividedBy(采购数量);
            不含税成本 = 含税成本.dividedBy(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
        } else if (含税成本.greaterThan(Money.ZERO)) {
            不含税成本 = 含税成本.dividedBy(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
        } else {
            含税成本 = 不含税成本.times(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
        }

        if (this.#editingRow === null) {
            this.#giftCounter++;
            //构建一行tr
            const newRow = document.createElement('tr');
            newRow.innerHTML =
                `
                        <td class="u-semibold item-name">${礼品名称}</td>
                        <td class="u-text-end">${礼品数量}</td>
                        <td class="u-text-end">${含税成本.options.prefix + 含税成本.toLocaleFixed(2)}</td>
                        <td class="u-text-end">${不含税成本.options.prefix + 不含税成本.toLocaleFixed(2)}</td>
                        <td class="u-text-end">${公允价值.options.prefix + 公允价值.toLocaleFixed(2)}</td>
                        <td class="u-text-end">${进项税率}</td>
                        <td class="u-text-end">${销项税率}</td>
                        <td class="u-text-end">${售前回收}</td>
                        <td class="u-text-end">${售中回收}</td>
                        <td class="u-text-end">${售后回收}</td>
                        <td class="u-text-end u-semibold ${subjectColor}">${科目类型}</td>
                        <td class="u-text-center">
                            <div class="ui-btn-group ui-btn-group-sm">
                                <button class="ui-btn ui-btn-outline-primary modify">
                                    <i class="bi bi-pencil"></i>
                                </button>
                                <button class="ui-btn ui-btn-outline-danger remove">
                                    <i class="bi bi-trash"></i>
                                </button>
                            </div>
                        </td>
                    `
            const tbody = document.getElementById('giftContainer');
            newRow.dataset.purchaseAmount = rawPurchaseAmount || 0;
            newRow.dataset.purchaseQuantity = rawPurchaseQuantity || 0;
            newRow.dataset.rowIndex = tbody.querySelectorAll('tr').length;

            //添加事件监听（行内按钮回指本表实例）
            newRow.querySelector('.modify').addEventListener('click', (e) => {
                this.modifyRow(e);
            });
            newRow.querySelector('.remove').addEventListener('click', (e) => {
                this.removeRow(e);
            });

            tbody.appendChild(newRow);
        } else {
            const cells = this.#editingRow.querySelectorAll('td');
            cells[0].textContent = 礼品名称;
            cells[1].textContent = 礼品数量;
            cells[2].textContent = 含税成本.options.prefix + 含税成本.toLocaleFixed(2);
            cells[3].textContent = 不含税成本.options.prefix + 不含税成本.toLocaleFixed(2);
            cells[4].textContent = 公允价值.options.prefix + 公允价值.toLocaleFixed(2);
            cells[5].textContent = 进项税率;
            cells[6].textContent = 销项税率;
            cells[7].textContent = 售前回收;
            cells[8].textContent = 售中回收;
            cells[9].textContent = 售后回收;
            cells[10].textContent = 科目类型;
            if (科目类型 === "视同销售") {
                cells[10].classList.remove('u-success');
                cells[10].classList.add('u-danger');
            } else {
                cells[10].classList.remove('u-danger');
                cells[10].classList.add('u-success');
            }
        }

        //关闭模态窗
        deps.modal("paramsModal_Gift").hide();
    }

    modifyRow(e) {
        const deps = this.#deps;
        this.#editingRow = e.target.closest('tr');
        const tds = e.target.closest('tr').querySelectorAll('td');
        document.getElementById("gift-name").value = tds[0].textContent;
        document.getElementById("gift-num").value = tds[1].textContent;
        document.getElementById("gift-purchase_amount").value = this.#editingRow.dataset.purchaseAmount || 0;
        document.getElementById("gift-purchase_quantity").value = this.#editingRow.dataset.purchaseQuantity || 0;
        document.getElementById("gift-cost_withtax").value = deps.sanitizeNumber(tds[2].textContent);
        document.getElementById("gift-cost_notax").value = deps.sanitizeNumber(tds[3].textContent);
        document.getElementById("gift-fair_value").value = deps.sanitizeNumber(tds[4].textContent);
        document.getElementById("gift-input_rate").value = deps.sanitizeNumber(tds[5].textContent);
        document.getElementById("gift-output_rate").value = deps.sanitizeNumber(tds[6].textContent);
        document.getElementById("gift-refund_bef_rec").value = deps.sanitizeNumber(tds[7].textContent);
        document.getElementById("gift-refund_ing_rec").value = deps.sanitizeNumber(tds[8].textContent);
        document.getElementById("gift-refund_aft_rec").value = deps.sanitizeNumber(tds[9].textContent);
        document.getElementById("gift-deemedSale").checked = (tds[10].textContent === "视同销售");
        deps.modal("paramsModal_Gift").show();
    }

    removeRow(e) {
        const tr = e.target.closest('tr');
        tr.remove();
        this.modifyTrNum();
    }

    modifyTrNum() {
        // 重新计算序号并更新计数器
        const rows = this.#deps.el('giftContainer').querySelectorAll('tr');
        rows.forEach(function (row, index) {
            row.dataset.rowIndex = index;
            const rowIndexCell = row.querySelector('th');
            if (rowIndexCell) { rowIndexCell.textContent = index + 1; }
        });
        // 更新总行数
        this.#giftCounter = rows.length;
    }

    loadParams(data) {
        // 直接将数组项写入表格，移除全局计数器与复杂处理
        const tbody = this.#deps.el('giftContainer');
        if (!tbody) return;
        tbody.innerHTML = '';
        if (!Array.isArray(data)) return;

        for (const [index, item] of data.entries()) {
            if (!item) continue;
            const name = item.name || '';
            if (!name || String(name).trim() === '') continue;
            // 直接读取属性并格式化
            const quantity = (item.quantity.toLocaleString() ?? 1);
            const purchaseAmount = (item.purchaseAmount.options.prefix + item.purchaseAmount.toLocaleFixed(2) ?? 0);
            const purchaseQuantity = (item.purchaseQuantity.toLocaleString() + item.purchaseQuantity.options.suffix ?? 0);
            const valueIncTax = (item.valueExcTax.options.prefix + item.valueIncTax.toLocaleFixed(2) ?? 0);
            const valueExcTax = (item.valueExcTax.options.prefix + item.valueExcTax.toLocaleFixed(2) ?? 0);
            const fairValue = (item.fairValue.options.prefix + item.fairValue.toLocaleFixed(2) ?? 0);

            const inputRate = (item.inputRate.toPercentString(2) ?? '');
            const outputRate = (item.outputRate.toPercentString(2) ?? '');
            const refundBefRec = (item.refundBefRec.toPercentString(2) ?? '');
            const refundIngRec = (item.refundIngRec.toPercentString(2) ?? '');
            const refundAftRec = (item.refundAftRec.toPercentString(2) ?? '');
            const subjectType = item.subjectType || '销售费用';

            const subjectColor = subjectType === "视同销售" ? 'u-danger' : 'u-success';

            const newRow = document.createElement('tr');
            newRow.innerHTML = `
                    <td class="u-semibold item-name">${name}</td>
                    <td class="u-text-end">${quantity}</td>
                    <td class="u-text-end">${valueIncTax}</td>
                    <td class="u-text-end">${valueExcTax}</td>
                    <td class="u-text-end">${fairValue}</td>
                    <td class="u-text-end">${inputRate}</td>
                    <td class="u-text-end">${outputRate}</td>
                    <td class="u-text-end">${refundBefRec}</td>
                    <td class="u-text-end">${refundIngRec}</td>
                    <td class="u-text-end">${refundAftRec}</td>
                    <td class="u-text-end u-semibold ${subjectColor}">${subjectType}</td>
                <td class="u-text-center">
                    <div class="ui-btn-group ui-btn-group-sm">
                        <button class="ui-btn ui-btn-outline-primary modify"><i class="bi bi-pencil"></i></button>
                        <button class="ui-btn ui-btn-outline-danger remove"><i class="bi bi-trash"></i></button>
                    </div>
                </td>
            `;
            newRow.querySelector('.modify')?.addEventListener('click', (e) => { this.modifyRow(e); });
            newRow.querySelector('.remove')?.addEventListener('click', (e) => { this.removeRow(e); });
            tbody.appendChild(newRow);
        }
        // 更新 giftCounter，保证后续 addRow 使用正确的序号
        try {
            this.#giftCounter = tbody.querySelectorAll('tr').length;
        } catch (err) {
            // 保守回退：若查询失败不影响主流程
            this.#giftCounter = data.length || 0;
        }
    }
}
