/**
 * 方案计算摘要：保存参数/打开报告时缓存到 PlanMeta.summary，
 * 工作台无需打开报告即可显示利润等关键结论。
 *
 * 数值规范：
 * - 金额/单量/GMV 等一律保存 Decimal 字符串（不落浮点数）；
 * - 三率保存 Decimal 除法后的比值字符串（如 "0.0373"），展示时再格式化；
 * - 读取时 normalizePlanSummary 转为展示用 Number（只在渲染层用）。
 */
import Decimal from '../decimal.mjs';

const ZERO = new Decimal(0);

/** 把 Decimal/Money/Integer/Percentage/number 统一转成 Decimal */
function toDecimal(value) {
    if (value === null || value === undefined) return ZERO;
    if (value instanceof Decimal) return value;
    if (typeof value.toDecimal === 'function') return value.toDecimal();
    if (value && typeof value.value === 'object' && value.value) return new Decimal(value.value);
    return new Decimal(value);
}

/** 输出为字符串（避免浮点误差进入持久化） */
function toText(value) {
    return toDecimal(value).toString();
}

function ratio(numerator, denominator) {
    const d = toDecimal(denominator);
    if (d.isZero()) return null;
    return toDecimal(numerator).div(d).toString();
}

/** 从报告实体里抽取摘要 */
export function buildPlanSummary(report) {
    const ext = report.modelReportExt;
    const sales = report.modelReportSalesRevenue;
    const ad = report.modelReportAdvertising;

    const profit = toDecimal(ext.利润);
    const revenue = toDecimal(sales.收入_退款后);
    const totalCost = toDecimal(ext.总成本);
    const adCost = toDecimal(ad.广告费用_有效成本);

    return {
        profit: toText(profit),
        revenue: toText(revenue),
        totalCost: toText(totalCost),
        adCost: toText(adCost),
        profitRate: ratio(profit, revenue),
        costProfitRate: ratio(profit, totalCost),
        adReturnRate: ratio(profit, adCost),
        orderCount: toText(sales.订单数量_退款前),
        effectiveOrderCount: toText(sales.订单数量_退款后),
        gmv: toText(sales.GMV_退款前),
        refundCost: toText(ext.因退款造成的成本损失),
        refundProfit: toText(ext.因退款造成的利润损失),
        computedAt: new Date().toISOString(),
    };
}

/** 归一化持久化后的摘要（Decimal 字符串 → 展示用 Number，仅渲染层使用） */
export function normalizePlanSummary(raw) {
    if (!raw) return null;
    const num = (value) => {
        if (value === null || value === undefined || value === '') return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    };
    return {
        profit: num(raw.profit),
        revenue: num(raw.revenue),
        totalCost: num(raw.totalCost),
        adCost: num(raw.adCost),
        profitRate: num(raw.profitRate),
        costProfitRate: num(raw.costProfitRate),
        adReturnRate: num(raw.adReturnRate),
        orderCount: num(raw.orderCount),
        effectiveOrderCount: num(raw.effectiveOrderCount),
        gmv: num(raw.gmv),
        refundCost: num(raw.refundCost),
        refundProfit: num(raw.refundProfit),
        computedAt: raw.computedAt || null,
    };
}
