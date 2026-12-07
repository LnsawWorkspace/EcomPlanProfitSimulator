/**
 * 售价分析图入口：把售价作为 X 轴交给通用折线渲染器。
 * 契约：buildSeries 输出与 ECharts 版逐字段一致的 series 形状，供发布 __ecomplan.graph。
 */
import { buildLineSeries, renderLineGraph } from './lineGraphD3.js';

const xOf = (item) => item.planParams.modelPlanParamsSale.salePrice.toNumber();

export function buildSeries(results) {
    return buildLineSeries(results, xOf);
}

export function renderSaleGraph(container, results, planParams) {
    const step = parseFloat((document.getElementById('sale-graph-step') || {}).value) || 0.1;
    const currentPrice = planParams?.modelPlanParamsSale?.salePrice?.toNumber();
    return renderLineGraph(container, results, {
        xOf,
        xLabel: '售价',
        stepValue: step,
        showStrip: false,
        hiddenKeys: ['growthAmountRate'],
        currentMark: Number.isFinite(currentPrice) ? { value: currentPrice, label: '方案售价' } : null,
    });
}