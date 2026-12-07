/**
 * 报告页税务派生：增值税（销项/进项/视同销售补税/应纳）+ 企业所得税两档。
 * 纯函数：只读入参 reportData 与费率，不读 DOM、不写 DOM；格式化留给页面（Format）。
 * 口径：销项 = 销售额含税 − 收入不含税；进项 = Σ 不含税有效成本 × 进项税率；
 * 视同销售补税 = Σ 赠品额外缴税；应纳 = 销项 − 进项 + 补税；所得税 = max(0, 利润 + 广告抵扣调增) × 25%。
 * 相对路径基准：本文件在 page/planReport/js/report/，引仓库根依赖须四层 ../../../../（N16 门禁校验）。
 */
import Decimal from '../../../../infrastructure/decimal.mjs';
import * as Format from '../../../../infrastructure/utils/Format.js';

/** 企业所得税税率 25% */
export const CIT_RATE = new Decimal('0.25');

/**
 * 增值税
 * @param {Object} reportData Entity_PlanReport
 * @param {Object} [advertisingInputRate] 广告费进项税率（Percentage）；不传则视为 0
 * @returns {{output: Decimal, input: Decimal, deemed: Decimal, payable: Decimal}}
 */
export function calcVat(reportData, advertisingInputRate) {
    const ZERO = new Decimal(0);
    const asDecimal = (value) => Format.toDecimal(value);
    const rateOf = (item) => asDecimal(item.进项税率);
    const sumInputTax = (items, amountOf) => (items || []).reduce(
        (sum, item) => sum.plus(asDecimal(amountOf(item)).times(rateOf(item))), ZERO);
    const goods = sumInputTax(reportData.modelReportGoodsCost?.明细, (item) => item.商品成本_有效成本);
    // 赠品税基 = 有效成本 − 额外缴税（额外缴税是视同销售销项税，不重复计入进项）
    const gifts = (reportData.modelReportGiftCost?.明细 || []).reduce((sum, item) => {
        const base = asDecimal(item.赠品成本_有效成本).minus(asDecimal(item.赠品成本_额外缴税));
        return sum.plus(base.times(rateOf(item)));
    }, ZERO);
    const per = sumInputTax(reportData.modelreportEnpensePerOrder?.明细, (item) => item.费用成本_有效成本);
    const mn = sumInputTax(reportData.modelreportEnpenseMNPerOrder?.明细, (item) => item.费用成本_有效成本);
    const fixed = sumInputTax(reportData.modelReportEnpenseFixed?.明细, (item) => item.费用成本);
    const ad = asDecimal(reportData.modelReportAdvertising.广告费用_有效成本).times(asDecimal(advertisingInputRate));
    const deemed = (reportData.modelReportGiftCost?.明细 || []).reduce(
        (sum, item) => sum.plus(asDecimal(item.赠品成本_额外缴税)), ZERO);
    const output = asDecimal(reportData.modelReportSalesRevenue.销售金额_退款后)
        .minus(asDecimal(reportData.modelReportSalesRevenue.收入_退款后));
    const input = goods.plus(gifts).plus(per).plus(mn).plus(fixed).plus(ad);
    return { output, input, deemed, payable: output.minus(input).plus(deemed) };
}

/**
 * 企业所得税两档（15% / 30% 广告抵扣调增口径）
 * @param {Object} reportData Entity_PlanReport
 * @returns {{adjustment15: Decimal, adjustment30: Decimal, taxable15: Decimal, taxable30: Decimal, tax15: Decimal, tax30: Decimal}}
 */
export function calcIncomeTax(reportData) {
    const ext = reportData.modelReportExt;
    const profit = Format.toDecimal(ext.利润);
    const adjustment15 = Format.toDecimal(ext.广告抵扣调增金额_15);
    const adjustment30 = Format.toDecimal(ext.广告抵扣调增金额_30);
    const taxable15 = profit.plus(adjustment15);
    const taxable30 = profit.plus(adjustment30);
    return {
        adjustment15,
        adjustment30,
        taxable15,
        taxable30,
        tax15: taxable15.isNegative() ? new Decimal(0) : taxable15.times(CIT_RATE),
        tax30: taxable30.isNegative() ? new Decimal(0) : taxable30.times(CIT_RATE),
    };
}
