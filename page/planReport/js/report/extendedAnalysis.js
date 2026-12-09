/**
 * 报表扩展指标：利润增长金额 / 利润增长率
 *
 * 口径与原 ExtendedAnalysis 一致：
 *   利润增长金额 = 本期利润 − 上期利润
 *   利润增长率   = |本期利润 − 上期利润| ÷ 上期利润|（首点记 0）
 */
import Money from '../../../../infrastructure/Money.js';
import Percentage from '../../../../infrastructure/Percentage.js';

export function fillProfitGrowth(data) {
    if (!Array.isArray(data) || !data.length) return;
    for (let i = 0; i < data.length; i++) {
        if (i === 0) {
            data[i].modelReportExt.利润增长金额 = new Money(0, 4);
            data[i].modelReportExt.利润增长率 = new Percentage(0, 8);
            continue;
        }
        const current = data[i].modelReportExt.利润;
        const previous = data[i - 1].modelReportExt.利润;
        const diff = current.minus(previous);
        data[i].modelReportExt.利润增长金额 = new Money(diff, 4);
        // 上期利润为 0 时 0 不能做除数（保本点正好落在扫描点上），增长率记 0，避免 Infinity/NaN 抛 PercentageError
        const previousValue = Number(previous.toString());
        const rawRate = previousValue === 0 ? 0 : Number(diff.dividedBy(previous).toString());
        const rate = Number.isFinite(rawRate) ? Math.abs(rawRate) : 0;
        data[i].modelReportExt.利润增长率 = new Percentage(rate, 8);
    }
}