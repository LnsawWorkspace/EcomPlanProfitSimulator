/**
 * 售价分析图入口：把「售价」作为 X 轴交给通用折线渲染器。
 * 契约：buildSeries 输出与 ECharts 版逐字段一致的 series 形状，供发布 __ecomplan.graph。
 *
 * 两处参考标注（都画在当前这条曲线上）：
 *   - 蓝色（渲染器 currentMark）：当前方案「售价 × 方案单量」所在位置 —— 竖虚线 + 同利润水平线，
 *     文案「售价 XXX · 单量 XXX · 利润 XXX」；
 *   - 橙色（baselineMark）：改单量后，新曲线上利润最接近「原方案利润」的那个点 —— 水平虚线 +
 *     圆点 + 落到 X 轴的竖虚线，文案同上（这里的售价就是该点的 X 值）。
 *   基准利润由页面在参数被输入框改写前算好传入（见 planReportSaleGraph.js #computeBaseline）。
 */
import { buildLineSeries, renderLineGraph } from './lineGraphD3.js';
import { drawBaselineMark, markText, fmtPlain } from './baselineMark.js';

const xOf = (item) => item.planParams.modelPlanParamsSale.salePrice.toNumber();

export function buildSeries(results) {
    return buildLineSeries(results, xOf);
}

/**
 * @param {HTMLElement} container 图表容器
 * @param {Array} results 扫描结果
 * @param {Object} planParams 当前方案参数（可能已被输入框改写）
 * @param {{profit:number,quantity:number,salePrice:number,roi:number|null}|null} baseline 原方案利润基准；为空则不画橙色标注
 */
export function renderSaleGraph(container, results, planParams, baseline) {
    const step = parseFloat((document.getElementById('sale-graph-step') || {}).value) || 0.1;
    const currentPrice = planParams?.modelPlanParamsSale?.salePrice?.toNumber();
    const currentQty = planParams?.modelPlanParamsSale?.payOrderQuantity?.toNumber();
    const base = baseline && Number.isFinite(baseline.profit) ? baseline : null;

    // 蓝线只标「方案售价」在 X 轴上的位置
    return renderLineGraph(container, results, {
        xOf,
        xLabel: '售价',
        stepValue: step,
        showStrip: false,
        hiddenKeys: ['growthAmountRate'],
        currentMark: Number.isFinite(currentPrice) ? {
            value: currentPrice,
            text: '售价 ' + fmtPlain(currentPrice),
        } : null,
        overlay: base
            ? (ctx) => {
                // 利润线没打开时纵轴口径不是金额利润，参考线没有意义
                if (!ctx.active || !ctx.active.has('profit')) return;
                drawBaselineMark({
                    ...ctx,
                    baseProfit: base.profit,
                    labelPoint: (point) => markText(point.x, currentQty, point.profit),
                });
            }
            : undefined,
    });
}
