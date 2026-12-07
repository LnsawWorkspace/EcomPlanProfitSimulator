/**
 * 部分订单支出表：新增 / 编辑 / 删除 / 载入。
 * 只依赖 deps 窄接口，拿不到 PlanParamsManager 实例与其私有成员；本表状态留在模块内。
 * 相对路径基准：本文件在 page/planParams/js/forms/，引仓库根依赖须四层 ../../../../。
 */
import { validateExpenseBaseField } from '../params-validate.js';

export class ExpenseMnPerOrderTable {
    #deps;
    #editingRow = null;
    #expenseCounter = 0;
    #setSelectValue = null;

    constructor(deps) {
        this.#deps = deps;
    }

    /** 关闭弹窗后清掉"正在编辑的行" */
    reset() {
        this.#editingRow = null;
    }

    initSelectOptions() {
        const deps = this.#deps;
            const selectElement = document.getElementById("expenseMNPerOrder-base");
            let options = [];
            // 获取商品名称列表：遍历每个 tr，优先取 `td.item-name`（商品名列），
            // 若不存在则尝试第二个单元格（children[1]），最后过滤空值并去重
            const rows = Array.from(deps.el('goodsContainer').querySelectorAll('tr'));
            // 单次遍历收集并直接添加前缀，避免多次分配临时数组
            const goodsNamesSet = new Set();
            for (const row of rows) {
                const nameCell = row.querySelector('td.item-name') || row.querySelectorAll('td')[0] || row.children[1];
                const txt = nameCell ? String(nameCell.textContent || '').trim() : '';
                if (txt) goodsNamesSet.add('商品：' + txt);
            }
            options = ["-", "售价"];//暂时只支持售价
            // 清空现有选项
            selectElement.innerHTML = '';
            // 添加新选项
            options.forEach(optionText => {
                const option = document.createElement('option');
                option.value = optionText;
                option.textContent = optionText;
                selectElement.appendChild(option);
            });
            // 设置默认选中值为 "-"
            selectElement.value = "-";
            // 如果this.#setSelectValue不为null，则设置为该值
            if (this.#setSelectValue !== null) {
                selectElement.value = this.#setSelectValue;
                this.#setSelectValue = null; // 重置为null，避免影响下次调用
            }
    }

    addRow() {
        const deps = this.#deps;
            //获取数据
            let 费用名称 = document.getElementById("expenseMNPerOrder-name").value;
            if (!费用名称 || 费用名称.trim() === '') { deps.toast('error', "费用名称不能为空"); return; }
            // 原始输入
            const rawOrderPer = document.getElementById("expenseMNPerOrder-order_per").value;
            const rawCost = document.getElementById("expenseMNPerOrder-value").value;
            const rawInputRate = document.getElementById("expenseMNPerOrder-input_rate").value;
            const rawCostType = document.getElementById("expenseMNPerOrder-cost_type_money").checked;

            const rawBase = document.getElementById("expenseMNPerOrder-base").value;
            const rawBaseTax = document.getElementById("expenseMNPerOrder-with_tax").checked;

            const rawRefundBefPer = document.getElementById("expenseMNPerOrder-refund_bef_per").value;
            const rawRefundIngPer = document.getElementById("expenseMNPerOrder-refund_ing_per").value;
            const rawRefundAftPer = document.getElementById("expenseMNPerOrder-refund_aft_per").value;
            const rawRefundBefRec = document.getElementById("expenseMNPerOrder-refund_bef_rec").value;
            const rawRefundIngRec = document.getElementById("expenseMNPerOrder-refund_ing_rec").value;
            const rawRefundAftRec = document.getElementById("expenseMNPerOrder-refund_aft_rec").value;

            // 行级校验（每单比例/百分比金额 0–100、回收率 0–100）
            if (!deps.validateRowInputs([
                { id: 'expenseMNPerOrder-order_per', min: 0, max: 100, message: '每单比例必须在 0–100% 之间' },
            ])) return;
            if (!rawCostType && !deps.validateRowInputs([
                { id: 'expenseMNPerOrder-value', min: 0, max: 100, message: '百分比支出必须在 0–100% 之间' },
            ])) return;

            // 百分比支出必须选来源字段，否则阻断入表（字段级提示）
            if (!validateExpenseBaseField("expenseMNPerOrder-base", !rawCostType)) return;

            // 格式化后的展示值
            let 每单费用比例 = deps.pctFmt(rawOrderPer);
            let 费用金额 = rawCostType ? deps.money(rawCost) : deps.pctFmt(rawCost);
            let 进项税率 = deps.pctFmt(rawInputRate);
            let 计费类型 = rawCostType ? "num" : "per";
            let 计费基数 = 计费类型 === "num" ? "-" : rawBase; // 固定金额时强制为 "-"
            let 计费基数含税 = 计费类型 === "num" ? false : rawBaseTax ? true : false;
            let 售前退款 = deps.pctFmt(rawRefundBefPer);
            let 售中退款 = deps.pctFmt(rawRefundIngPer);
            let 售后退款 = deps.pctFmt(rawRefundAftPer);
            let 售前回收 = deps.pctFmt(rawRefundBefRec);
            let 售中回收 = deps.pctFmt(rawRefundIngRec);
            let 售后回收 = deps.pctFmt(rawRefundAftRec);

            if (this.#editingRow === null) {
                this.#expenseCounter++;
                //构建一行tr
                const newRow = document.createElement('tr');
                newRow.innerHTML =
                    `
                            <td class="u-semibold item-name">${费用名称}</td>
                            <td class="u-text-end">${每单费用比例}</td>
                            <td class="u-text-end">${费用金额}</td>
                            <td class="u-text-end">${进项税率}</td>
                            <td class="u-text-end">${计费类型 === "num" ? "固定金额" : "指定比例"}</td>
                            <td class="u-text-end">${计费基数}</td>
                            <td class="u-text-end">${计费类型 === "num" ? "-" : 计费基数含税 ? "含税" : "不含税"}</td>
                            <td class="u-text-end">${售前退款}</td>
                            <td class="u-text-end">${售中退款}</td>
                            <td class="u-text-end">${售后退款}</td>
                            <td class="u-text-end">${售前回收}</td>
                            <td class="u-text-end">${售中回收}</td>
                            <td class="u-text-end">${售后回收}</td>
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
                const tbody = document.getElementById('expenseMNPerOrderContainer');
                // 添加事件监听（行内按钮回指本表实例）
                newRow.querySelector('.modify').addEventListener('click', (e) => {
                    this.modifyRow(e);
                });
                newRow.querySelector('.remove').addEventListener('click', (e) => {
                    this.removeRow(e);
                });

                tbody.appendChild(newRow);
            } else {
                const cells = this.#editingRow.querySelectorAll('td');
                cells[0].textContent = 费用名称;
                cells[1].textContent = 每单费用比例;
                cells[2].textContent = 费用金额;
                cells[3].textContent = 进项税率;
                cells[4].textContent = 计费类型 === "num" ? "固定金额" : "指定比例";
                cells[5].textContent = 计费基数;
                cells[6].textContent = 计费基数含税 ? "含税" : "不含税";
                cells[7].textContent = 售前退款;
                cells[8].textContent = 售中退款;
                cells[9].textContent = 售后退款;
                cells[10].textContent = 售前回收;
                cells[11].textContent = 售中回收;
                cells[12].textContent = 售后回收;
            }
            //关闭模态窗
            deps.modal("paramsModal_ExpenseMNPerOrder").hide();
    }

    modifyRow(e) {
        const deps = this.#deps;
            this.#editingRow = e.target.closest('tr');
            const tds = e.target.closest('tr').querySelectorAll('td');
            document.getElementById("expenseMNPerOrder-name").value = tds[0].textContent;
            document.getElementById("expenseMNPerOrder-order_per").value = deps.sanitizeNumber(tds[1].textContent);
            document.getElementById("expenseMNPerOrder-value").value = deps.sanitizeNumber(tds[2].textContent);
            document.getElementById("expenseMNPerOrder-input_rate").value = deps.sanitizeNumber(tds[3].textContent);
            document.getElementById("expenseMNPerOrder-cost_type_money").checked = (tds[4].textContent === "固定金额");
            document.getElementById("expenseMNPerOrder-cost_type_percent").checked = (tds[4].textContent === "指定比例");
            document.getElementById("expenseMNPerOrder-base").value = deps.sanitizeNumber(tds[5].textContent);
            this.#setSelectValue = tds[5].textContent;
            document.getElementById("expenseMNPerOrder-with_tax").checked = (tds[6].textContent === "含税");
            document.getElementById("expenseMNPerOrder-no_tax").checked = (tds[6].textContent === "不含税");
            document.getElementById("expenseMNPerOrder-refund_bef_per").value = deps.sanitizeNumber(tds[7].textContent);
            document.getElementById("expenseMNPerOrder-refund_ing_per").value = deps.sanitizeNumber(tds[8].textContent);
            document.getElementById("expenseMNPerOrder-refund_aft_per").value = deps.sanitizeNumber(tds[9].textContent);
            document.getElementById("expenseMNPerOrder-refund_bef_rec").value = deps.sanitizeNumber(tds[10].textContent);
            document.getElementById("expenseMNPerOrder-refund_ing_rec").value = deps.sanitizeNumber(tds[11].textContent);
            document.getElementById("expenseMNPerOrder-refund_aft_rec").value = deps.sanitizeNumber(tds[12].textContent);
            deps.modal("paramsModal_ExpenseMNPerOrder").show();
    }

    removeRow(e) {
            const tr = e.target.closest('tr');
            tr.remove();
            this.modifyTrNum();
    }

    modifyTrNum() {
        const deps = this.#deps;
            // 重新计算序号并更新计数器
            const rows = deps.el('expenseMNPerOrderContainer').querySelectorAll('tr');
            rows.forEach(function (row, index) {
                row.dataset.rowIndex = index;
                const rowIndexCell = row.querySelector('th');
                if (rowIndexCell) { rowIndexCell.textContent = index + 1; }
            });
            // 更新总行数
            this.#expenseCounter = rows.length;
    }

    loadParams(data) {
        const deps = this.#deps;
            // 直接将数组项写入表格，移除全局计数器与复杂处理
            const tbody = deps.el('expenseMNPerOrderContainer');
            if (!tbody) return;
            tbody.innerHTML = '';
            if (!Array.isArray(data)) return;
            for (const [index, item] of data.entries()) {
                if (!item) continue;
                const name = item.name || '';
                if (!name || String(name).trim() === '') continue;
                // 直接读取属性并格式化
                const orderPer = (item.orderPer.toPercentString(2) ?? '');
                const value = item.valueType === 'num' ? (item.valueMoney.options.prefix + item.valueMoney.toLocaleFixed(2) ?? 0) : (item.valuePercentage.toPercentString(2) ?? '');
                const inputRate = (item.inputRate.toPercentString(2) ?? '');
                const valueType = item.valueType || 'num';
                const base = item.base || '-';
                const baseHaveTax = item.baseHaveTax ? true : false;
                const refundBefRec = (item.refundBefRec.toPercentString(2) ?? '');
                const refundIngRec = (item.refundIngRec.toPercentString(2) ?? '');
                const refundAftRec = (item.refundAftRec.toPercentString(2) ?? '');
                const refundBefPer = (item.refundBefPer.toPercentString(2) ?? '');
                const refundIngPer = (item.refundIngPer.toPercentString(2) ?? '');
                const refundAftPer = (item.refundAftPer.toPercentString(2) ?? '');
                const newRow = document.createElement('tr');
                newRow.innerHTML = `
                        <td class="u-semibold item-name">${name}</td>
                        <td class="u-text-end">${orderPer}</td>
                        <td class="u-text-end">${value}</td>
                        <td class="u-text-end">${inputRate}</td>
                        <td class="u-text-end">${valueType === 'num' ? '固定金额' : '指定比例'}</td>
                        <td class="u-text-end">${base}</td>
                        <td class="u-text-end">${valueType === "num" ? "-" : baseHaveTax ? '含税' : '不含税'}</td>
                        <td class="u-text-end">${refundBefPer}</td>
                        <td class="u-text-end">${refundIngPer}</td>
                        <td class="u-text-end">${refundAftPer}</td>
                        <td class="u-text-end">${refundBefRec}</td>
                        <td class="u-text-end">${refundIngRec}</td>
                        <td class="u-text-end">${refundAftRec}</td>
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
            // 更新 expenseCounter，保证后续 addRow 使用正确的序号
            try {
                this.#expenseCounter = tbody.querySelectorAll('tr').length;
            } catch (err) {
                // 保守回退：若查询失败不影响主流程
                this.#expenseCounter = data.length || 0;
            }
    }

}
