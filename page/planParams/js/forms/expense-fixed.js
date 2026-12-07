/**
 * 固定支出表：新增 / 编辑 / 删除 / 载入。
 * 只依赖 deps 窄接口，拿不到 PlanParamsManager 实例与其私有成员；本表状态留在模块内。
 * 相对路径基准：本文件在 page/planParams/js/forms/，引仓库根依赖须四层 ../../../../。
 */
import { validateExpenseBaseField } from '../params-validate.js';

export class ExpenseFixedTable {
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
            const selectElement = document.getElementById("expenseFixed-base");
            let options = [];
            options = ["-", "付款金额", "销售金额", "收入", "利润"]; // 暂时只支持售价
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
            let 费用名称 = document.getElementById("expenseFixed-name").value;
            if (!费用名称 || 费用名称.trim() === '') { deps.toast('error', "费用名称不能为空"); return; }
            // 原始输入
            const rawCost = document.getElementById("expenseFixed-value").value;
            const rawInputRate = document.getElementById("expenseFixed-input_rate").value;
            const rawCostType = document.getElementById("expenseFixed-cost_type_money").checked;
            const rawBase = document.getElementById("expenseFixed-base").value;

            // 行级校验（固定支出百分比 0–100）
            if (!rawCostType && !deps.validateRowInputs([
                { id: 'expenseFixed-value', min: 0, max: 100, message: '百分比支出必须在 0–100% 之间' },
            ])) return;

            // 百分比支出必须选来源字段，否则阻断入表（字段级提示）
            if (!validateExpenseBaseField("expenseFixed-base", !rawCostType)) return;

            // 格式化后的展示值
            let 费用金额 = rawCostType ? deps.money(rawCost) : deps.pctFmt(rawCost);
            let 进项税率 = deps.pctFmt(rawInputRate);
            let 计费类型 = rawCostType ? "num" : "per";
            let 计费基数 = 计费类型 === "num" ? "-" : rawBase; // 固定金额时强制为 "-"

            if (this.#editingRow === null) {
                this.#expenseCounter++;
                //构建一行tr
                const newRow = document.createElement('tr');
                newRow.innerHTML =
                    `
                            <td class="u-semibold item-name">${费用名称}</td>
                            <td class="u-text-end">${费用金额}</td>
                            <td class="u-text-end">${进项税率}</td>
                            <td class="u-text-end">${计费类型 === "num" ? "固定金额" : "指定比例"}</td>
                            <td class="u-text-end">${计费基数}</td>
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
                const tbody = document.getElementById('expenseFixedContainer');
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
                cells[1].textContent = 费用金额;
                cells[2].textContent = 进项税率;
                cells[3].textContent = 计费类型 === "num" ? "固定金额" : "指定比例";
                cells[4].textContent = 计费基数;
            }
            //关闭模态窗
            deps.modal("paramsModal_ExpenseFixed").hide();
    }

    modifyRow(e) {
        const deps = this.#deps;
            this.#editingRow = e.target.closest('tr');
            const tds = e.target.closest('tr').querySelectorAll('td');
            document.getElementById("expenseFixed-name").value = tds[0].textContent;
            document.getElementById("expenseFixed-value").value = deps.sanitizeNumber(tds[1].textContent);
            document.getElementById("expenseFixed-input_rate").value = deps.sanitizeNumber(tds[2].textContent);
            document.getElementById("expenseFixed-cost_type_money").checked = (tds[3].textContent === "固定金额");
            document.getElementById("expenseFixed-cost_type_percent").checked = (tds[3].textContent === "指定比例");
            document.getElementById("expenseFixed-base").value = deps.sanitizeNumber(tds[4].textContent);
            this.#setSelectValue = tds[4].textContent;
            deps.modal("paramsModal_ExpenseFixed").show();
    }

    removeRow(e) {
            const tr = e.target.closest('tr');
            tr.remove();
            this.modifyTrNum();
    }

    modifyTrNum() {
        const deps = this.#deps;
            // 重新计算序号并更新计数器
            const rows = deps.el('expenseFixedContainer').querySelectorAll('tr');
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
            const tbody = deps.el('expenseFixedContainer');
            if (!tbody) return;
            tbody.innerHTML = '';
            if (!Array.isArray(data)) return;
            for (const [index, item] of data.entries()) {
                                if (!item) continue;
                const name = item.name || '';
                if (!name || String(name).trim() === '') continue;
                // 直接读取属性并格式化
                const value = item.valueType === 'num' ? (item.valueMoney.options.prefix + item.valueMoney.toLocaleFixed(2) ?? 0) : (item.valuePercentage.toPercentString(2) ?? '');
                const inputRate = (item.inputRate.toPercentString(2) ?? '');
                const valueType = item.valueType || 'num';
                const base = item.base || '-';
                const newRow = document.createElement('tr');
                newRow.innerHTML = `
                        <td class="u-semibold item-name">${name}</td>
                        <td class="u-text-end">${value}</td>
                        <td class="u-text-end">${inputRate}</td>
                        <td class="u-text-end">${valueType === 'num' ? '固定金额' : '指定比例'}</td>
                        <td class="u-text-end">${base}</td>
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
