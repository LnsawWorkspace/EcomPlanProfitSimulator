/**
 * 单量分析图入口：把单量作为 X 轴交给通用折线渲染器。
 * 契约：series 与该页 ECharts 版保持一致（利润 / 广告 / 利润率 / 成本利润率）。
 *
 * 两处参考标注（都画在当前这条曲线上）：
 *   - 蓝色（渲染器 currentMark）：当前方案「售价 × 方案单量」所在位置 —— 竖虚线 + 同利润水平线，
 *     文案「售价 XXX · 单量 XXX · 利润 XXX」；
 *   - 橙色（baselineMark）：改价后，新曲线上利润最接近「原方案利润」的那个点 —— 水平虚线 +
 *     圆点 + 落到 X 轴的竖虚线，文案同上（这里的单量就是该点的 X 值）。
 *   基准利润由页面在参数被输入框改写前算好传入（见 planReportVolumeGraph.js #computeBaseline）。
 */
import { buildLineSeries, renderLineGraph } from './lineGraphD3.js';
import { drawBaselineMark, markText, fmtInteger } from './baselineMark.js';

const xOf = (item) => item.planParams.modelPlanParamsSale.payOrderQuantity.toNumber();
const SERIES_NAMES = ['利润', '广告', '利润率', '成本利润率'];

export function buildSeries(results) {
    return buildLineSeries(results, xOf, { seriesNames: SERIES_NAMES });
}

/**
 * @param {HTMLElement} container 图表容器
 * @param {Array} results 扫描结果
 * @param {Object} planParams 当前方案参数（可能已被输入框改写）
 * @param {{profit:number,quantity:number,salePrice:number,roi:number|null}|null} baseline 原方案利润基准；为空则不画橙色标注
 */
export function renderVolumeGraph(container, results, planParams, baseline) {
    const step = parseFloat((document.getElementById('volume-graph-step') || {}).value) || 10;
    const currentQty = planParams?.modelPlanParamsSale?.payOrderQuantity?.toNumber();
    const priceValue = Number(planParams?.modelPlanParamsSale?.salePrice?.toString?.());
    const base = baseline && Number.isFinite(baseline.profit) ? baseline : null;

    // 蓝线只标「方案单量」在 X 轴上的位置
    return renderLineGraph(container, results, {
        xOf,
        xLabel: '单量',
        stepValue: step,
        showStrip: false,
        hiddenKeys: ['growthAmount', 'growthRate', 'growthAmountRate'],
        seriesNames: SERIES_NAMES,
        xTickDecimals: 0,
        xDecimals: 0,
        currentMark: Number.isFinite(currentQty) ? {
            value: currentQty,
            text: '单量 ' + fmtInteger(currentQty),
        } : null,
        overlay: base
            ? (ctx) => {
                // 利润线没打开时纵轴口径不是金额利润，参考线没有意义
                if (!ctx.active || !ctx.active.has('profit')) return;
                drawBaselineMark({
                    ...ctx,
                    baseProfit: base.profit,
                    labelPoint: (point) => markText(priceValue, point.x, point.profit),
                });
            }
            : undefined,
    });
}
