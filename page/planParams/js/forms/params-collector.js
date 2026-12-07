/**
 * 保存时从页面表单收集参数并构造领域模型（无状态；读取 → 校验 → 记错误 → 构造 是一个原子过程）。
 * 只依赖 deps 窄接口，拿不到 PlanParamsManager 实例与其私有成员。
 * 相对路径基准：本文件在 page/planParams/js/forms/，引仓库根依赖须四层 ../../../../。
 */
import Decimal from '../../../../infrastructure/decimal.mjs';
import Money from '../../../../infrastructure/Money.js';
import Integer from '../../../../infrastructure/Integer.js';
import Percentage from '../../../../infrastructure/Percentage.js';
import { Model_PlanParams_Sale } from '../../../../domain/plan/Model_PlanParams_Sale.js';
import { Model_PlanParams_Refund } from '../../../../domain/plan/Model_PlanParams_Refund.js';
import { Model_PlanParams_Goods } from '../../../../domain/plan/Model_PlanParams_Goods.js';
import { Model_PlanParams_Gift } from '../../../../domain/plan/Model_PlanParams_Gift.js';
import { Model_PlanParams_Expense_PerOrder } from '../../../../domain/plan/Model_PlanParams_Expense_PerOrder.js';
import { Model_PlanParams_Expense_MNPerOrder } from '../../../../domain/plan/Model_PlanParams_Expense_MNPerOrder.js';
import { Model_PlanParams_Expense_Fixed } from '../../../../domain/plan/Model_PlanParams_Expense_Fixed.js';
import { Model_PlanParams_Advertising } from '../../../../domain/plan/Model_PlanParams_Advertising.js';

export class ParamsCollector {
    #deps;

    constructor(deps) {
        this.#deps = deps;
    }

    getParams_Sale() {
            let 售价 = document.getElementById("sale_price").value;
            let 类型 = document.getElementById("sale_method_cost").checked ? "cost" : "fair";
            let 单量 = document.getElementById("sale_Number").value;

            if (!售价 || isNaN(售价) || Number(售价) <= 0) {
                throw new Error("请输入有效的正数作为售价");
            }

            if (!单量 || isNaN(单量) || !Number.isInteger(Number(单量)) || Number(单量) <= 0) {
                throw new Error("请输入有效的正整数作为单量");
            }

            return new Model_PlanParams_Sale({ salePrice: 售价, method: 类型, payOrderQuantity: 单量 });
    }

    getParams_Refund() {
            let refundBefPer = Decimal(document.getElementById("refund_bef_per").value || 0).div(100);
            let refundIngPer = Decimal(document.getElementById("refund_ing_per").value || 0).div(100);
            let refundAftPer = Decimal(document.getElementById("refund_aft_per").value || 0).div(100);

            if (!refundBefPer.isFinite() || refundBefPer.lessThan(0) || refundBefPer.greaterThan(1)) {
                throw new Error("请输入有效的售前退款比例（0-100%）");
            }
            if (!refundIngPer.isFinite() || refundIngPer.lessThan(0) || refundIngPer.greaterThan(1)) {
                throw new Error("请输入有效的售中退款比例（0-100%）");
            }
            if (!refundAftPer.isFinite() || refundAftPer.lessThan(0) || refundAftPer.greaterThan(1)) {
                throw new Error("请输入有效的售后退款比例（0-100%）");
            }

            if (refundBefPer.plus(refundIngPer).plus(refundAftPer).greaterThan(1)) {
                throw new Error("退款比例总和不能超过100%");
            }

            return new Model_PlanParams_Refund({
                refundBefPer: refundBefPer,
                refundIngPer: refundIngPer,
                refundAftPer: refundAftPer
            });
    }

    getParams_Advertising() {
            let advertisingName = document.getElementById("advertising_name").value;
            let advertisingRoi = document.getElementById("advertising_roi").value;
            let advertisingRate = Decimal(document.getElementById("advertising_rate").value || 0).div(100);
            let advertisingRefundBefRec = Decimal(document.getElementById("advertising_refund_bef_rec").value || 0).div(100);
            let advertisingRefundIngRec = Decimal(document.getElementById("advertising_refund_ing_rec").value || 0).div(100);
            let advertisingRefundAftRec = Decimal(document.getElementById("advertising_refund_aft_rec").value || 0).div(100);

            if (!advertisingName || advertisingName.trim() === '') {
                return null; // 广告名称为空时，返回null表示不使用广告参数
            }
            if (!advertisingRoi || isNaN(advertisingRoi) || Number(advertisingRoi) <= 0) {
                throw new Error("请输入有效的广告ROI");
            }
            if (isNaN(advertisingRate) || Number(advertisingRate) < 0 || Number(advertisingRate) > 100) {
                throw new Error("请输入有效的广告税率（0-100%）");
            }
            if (isNaN(advertisingRefundBefRec) || Number(advertisingRefundBefRec) < 0 || Number(advertisingRefundBefRec) > 1) {
                throw new Error("请输入有效的广告售前回收率（0-100%）");
            }
            if (isNaN(advertisingRefundIngRec) || Number(advertisingRefundIngRec) < 0 || Number(advertisingRefundIngRec) > 1) {
                throw new Error("请输入有效的广告售中回收率（0-100%）");
            }
            if (isNaN(advertisingRefundAftRec) || Number(advertisingRefundAftRec) < 0 || Number(advertisingRefundAftRec) > 1) {
                throw new Error("请输入有效的广告售后回收率（0-100%）");
            }

            return new Model_PlanParams_Advertising({
                name: advertisingName,
                roi: advertisingRoi,
                inputRate: advertisingRate,
                refundBefRec: advertisingRefundBefRec,
                refundIngRec: advertisingRefundIngRec,
                refundAftRec: advertisingRefundAftRec
            });
    }

    getParams_Goods() {
        const deps = this.#deps;
            let goods = [];
            deps.el('goodsContainer').querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 4) return;

                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';

                const name = text(0);
                if (!name) return; // 跳过空名称的行

                const numRaw = deps.sanitizeNumber(text(1));
                const purchaseAmountRaw = item.dataset.purchaseAmount || 0;
                const purchaseQuantityRaw = item.dataset.purchaseQuantity || 0;
                const valueIncTaxRaw = deps.sanitizeNumber(text(2));
                const valueExcTaxRaw = deps.sanitizeNumber(text(3));
                const fairValueRaw = deps.sanitizeNumber(text(4));

                const inputRateRaw = deps.sanitizeNumber(text(5));
                const outputRateRaw = deps.sanitizeNumber(text(6));

                const refundBefRaw = deps.sanitizeNumber(text(7));
                const refundIngRaw = deps.sanitizeNumber(text(8));
                const refundAftRaw = deps.sanitizeNumber(text(9));

                // 构建 DTO，保留原始字符串或解析为 Decimal（Model 会使用 ValidateUtils.decimal/decimalRange 进行最终校验）
                const dto = {
                    name: name,
                    quantity: numRaw || 1,
                    purchaseAmount: purchaseAmountRaw || 0,
                    purchaseQuantity: purchaseQuantityRaw || 0,
                    valueIncTax: valueIncTaxRaw || 0,
                    valueExcTax: valueExcTaxRaw || 0,
                    // 税率与回收率统一以 0-1 小数表示（如果单元格为空则不传，Model 会使用默认值）
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    outputRate: outputRateRaw ? (new Decimal(outputRateRaw)).div(100) : inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    fairValue: fairValueRaw || 0,
                    refundBefRec: refundBefRaw ? (new Decimal(refundBefRaw)).div(100) : undefined,
                    refundIngRec: refundIngRaw ? (new Decimal(refundIngRaw)).div(100) : undefined,
                    refundAftRec: refundAftRaw ? (new Decimal(refundAftRaw)).div(100) : undefined,
                };

                try {
                    const rowData = new Model_PlanParams_Goods(dto);
                    goods.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    deps.noteRowError('商品成本明细', '商品', name, e.message, item);
                }
            });
            return goods;
    }

    getParams_Gift() {
        const deps = this.#deps;
            let gifts = [];
            deps.el('giftContainer').querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 4) return;

                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';

                const name = text(0);
                if (!name) return; // 跳过空名称的行

                const numRaw = deps.sanitizeNumber(text(1));
                const purchaseAmountRaw = item.dataset.purchaseAmount || 0;
                const purchaseQuantityRaw = item.dataset.purchaseQuantity || 0;
                const valueIncTaxRaw = deps.sanitizeNumber(text(2));
                const valueExcTaxRaw = deps.sanitizeNumber(text(3));
                const fairValueRaw = deps.sanitizeNumber(text(4));

                const inputRateRaw = deps.sanitizeNumber(text(5));
                const outputRateRaw = deps.sanitizeNumber(text(6));

                const refundBefRaw = deps.sanitizeNumber(text(7));
                const refundIngRaw = deps.sanitizeNumber(text(8));
                const refundAftRaw = deps.sanitizeNumber(text(9));

                const subjectTypeRaw = text(10);

                // 构建 DTO，保留原始字符串或解析为 Decimal（Model 会使用 ValidateUtils.decimal/decimalRange 进行最终校验）
                const dto = {
                    name: name,
                    quantity: numRaw || 1,
                    purchaseAmount: purchaseAmountRaw || 0,
                    purchaseQuantity: purchaseQuantityRaw || 0,
                    valueIncTax: valueIncTaxRaw || 0,
                    valueExcTax: valueExcTaxRaw || 0,
                    // 税率与回收率统一以 0-1 小数表示（如果单元格为空则不传，Model 会使用默认值）
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    outputRate: outputRateRaw ? (new Decimal(outputRateRaw)).div(100) : inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    fairValue: fairValueRaw || 0,
                    refundBefRec: refundBefRaw ? (new Decimal(refundBefRaw)).div(100) : undefined,
                    refundIngRec: refundIngRaw ? (new Decimal(refundIngRaw)).div(100) : undefined,
                    refundAftRec: refundAftRaw ? (new Decimal(refundAftRaw)).div(100) : undefined,
                    subjectType: subjectTypeRaw || '其他',
                };

                try {
                    const rowData = new Model_PlanParams_Gift(dto);
                    gifts.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    deps.noteRowError('赠品成本明细', '赠品', name, e.message, item);
                }
            });
            return gifts;
    }

    getParams_Expense_PerOrder() {
        const deps = this.#deps;
            let expenses = [];
            deps.el('expensePerOrderContainer').querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 2) return;
                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';

                const name = text(0);
                if (!name) return; // 跳过空名称的行
                const amountRaw = deps.sanitizeNumber(text(1));
                const inputRateRaw = deps.sanitizeNumber(text(2));
                const typeText = text(3);
                const baseRaw = text(4);
                const baseHaveTaxText = text(5);
                const refundBefRaw = deps.sanitizeNumber(text(6));
                const refundIngRaw = deps.sanitizeNumber(text(7));
                const refundAftRaw = deps.sanitizeNumber(text(8));

                // 解析计费类型：显示文本到内部值 ('num'|'per')
                const valueType = (typeText === '固定金额') ? 'num' : 'per';
                if (valueType === 'per' && (!baseRaw || baseRaw === '-')) {
                    // 百分比支出必须有来源字段，否则计算侧会静默算出 0
                    throw new Error(`「${name}」是百分比支出，但没有选择「来源字段」；请选择来源字段后再保存。`);
                }

                const baseHaveTax = (baseHaveTaxText === '含税');

                // 构建 DTO，按 Model_PlanParams_Expense_PerOrder 的字段要求传递
                const dto = {
                    name: name,
                    // value: 金额原值或百分比（如果是百分比则传 0-1 的 Decimal）
                    valueMoney: (valueType === 'num') ? (amountRaw || 0) : 0,
                    valuePercentage: (valueType === 'per') ? (amountRaw ? (new Decimal(amountRaw)).div(100) : 0) : 0,
                    valueType: valueType,
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    base: baseRaw,
                    baseHaveTax: baseHaveTax,
                    refundBefRec: refundBefRaw ? (new Decimal(refundBefRaw)).div(100) : undefined,
                    refundIngRec: refundIngRaw ? (new Decimal(refundIngRaw)).div(100) : undefined,
                    refundAftRec: refundAftRaw ? (new Decimal(refundAftRaw)).div(100) : undefined,
                };
                try {
                    const rowData = new Model_PlanParams_Expense_PerOrder(dto);
                    expenses.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    deps.noteRowError('运营成本明细', '每单支出', name, e.message, item);
                }
            });
            return expenses;
    }

    getParams_Expense_MNPerOrder() {
        const deps = this.#deps;
            let expenses = [];
            deps.el('expenseMNPerOrderContainer').querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 2) return;
                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';
                const name = text(0);
                if (!name) return; // 跳过空名称的行
                const orderPerRaw = deps.sanitizeNumber(text(1));
                const amountRaw = deps.sanitizeNumber(text(2));
                const inputRateRaw = deps.sanitizeNumber(text(3));
                const typeText = text(4);
                const baseRaw = text(5);
                const baseHaveTaxText = text(6);
                const refundBefPerRaw = deps.sanitizeNumber(text(7));
                const refundIngPerRaw = deps.sanitizeNumber(text(8));
                const refundAftPerRaw = deps.sanitizeNumber(text(9));
                const refundBefRecRaw = deps.sanitizeNumber(text(10));
                const refundIngRecRaw = deps.sanitizeNumber(text(11));
                const refundAftRecRaw = deps.sanitizeNumber(text(12));

                // 解析计费类型：显示文本到内部值 ('num'|'per')
                const valueType = (typeText === '固定金额') ? 'num' : 'per';
                if (valueType === 'per' && (!baseRaw || baseRaw === '-')) {
                    // 百分比支出必须有来源字段，否则计算侧会静默算出 0
                    throw new Error(`「${name}」是百分比支出，但没有选择「来源字段」；请选择来源字段后再保存。`);
                }
                const baseHaveTax = (baseHaveTaxText === '含税');
                // 构建 DTO，按 Model_PlanParams_Expense_MNPerOrder 的字段要求传递
                const dto = {
                    name: name,
                    orderPer: orderPerRaw ? (new Decimal(orderPerRaw)).div(100) : 0,
                    // value: 金额原值或百分比（如果是百分比则传 0-1 的 Decimal）
                    valueMoney: (valueType === 'num') ? (amountRaw || 0) : 0,
                    valuePercentage: (valueType === 'per') ? (amountRaw ? (new Decimal(amountRaw)).div(100) : 0) : 0,
                    valueType: valueType,
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    base: baseRaw,
                    baseHaveTax: baseHaveTax,
                    refundBefPer: refundBefPerRaw ? (new Decimal(refundBefPerRaw)).div(100) : undefined,
                    refundIngPer: refundIngPerRaw ? (new Decimal(refundIngPerRaw)).div(100) : undefined,
                    refundAftPer: refundAftPerRaw ? (new Decimal(refundAftPerRaw)).div(100) : undefined,
                    refundBefRec: refundBefRecRaw ? (new Decimal(refundBefRecRaw)).div(100) : undefined,
                    refundIngRec: refundIngRecRaw ? (new Decimal(refundIngRecRaw)).div(100) : undefined,
                    refundAftRec: refundAftRecRaw ? (new Decimal(refundAftRecRaw)).div(100) : undefined,
                };
                try {
                    const rowData = new Model_PlanParams_Expense_MNPerOrder(dto);
                    expenses.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    deps.noteRowError('运营成本明细', '部分订单支出', name, e.message, item);
                }
            });
            return expenses;
    }

    getParams_Expense_Fixed() {
        const deps = this.#deps;
            let expenses = [];
            deps.el('expenseFixedContainer').querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 2) return;
                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';

                const name = text(0);
                if (!name) return; // 跳过空名称的行
                const amountRaw = deps.sanitizeNumber(text(1));
                const inputRateRaw = deps.sanitizeNumber(text(2));
                const typeText = text(3);
                const baseRaw = text(4);
                const baseHaveTaxText = text(5);

                // 解析计费类型：显示文本到内部值 ('num'|'per')
                const valueType = (typeText === '固定金额') ? 'num' : 'per';
                if (valueType === 'per' && (!baseRaw || baseRaw === '-')) {
                    // 百分比支出必须有来源字段，否则计算侧会静默算出 0
                    throw new Error(`「${name}」是百分比支出，但没有选择「来源字段」；请选择来源字段后再保存。`);
                }

                // 构建 DTO，按 Model_PlanParams_Expense_Fixed 的字段要求传递
                const dto = {
                    name: name,
                    // value: 金额原值或百分比（如果是百分比则传 0-1 的 Decimal）
                    valueMoney: (valueType === 'num') ? (amountRaw || 0) : 0,
                    valuePercentage: (valueType === 'per') ? (amountRaw ? (new Decimal(amountRaw)).div(100) : 0) : 0,
                    valueType: valueType,
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    base: baseRaw,
                };
                try {
                    const rowData = new Model_PlanParams_Expense_Fixed(dto);
                    expenses.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    deps.noteRowError('运营成本明细', '固定支出', name, e.message, item);
                }
            });
            return expenses;
    }

}
