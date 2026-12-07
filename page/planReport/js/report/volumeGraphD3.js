/**
 * 单量分析图入口：把单量作为 X 轴交给通用折线渲染器。
 * 契约：series 与该页 ECharts 版保持一致（利润 / 广告 / 利润率 / 成本利润率）。
 */
import { buildLineSeries, renderLineGraph } from './lineGraphD3.js';

const xOf = (item) => item.planParams.modelPlanParamsSale.payOrderQuantity.toNumber();
const SERIES_NAMES = ['利润', '广告', '利润率', '成本利润率'];

export function buildSeries(results) {
    return buildLineSeries(results, xOf, { seriesNames: SERIES_NAMES });
}

export function renderVolumeGraph(container, results, planParams) {
    const step = parseFloat((document.getElementById('volume-graph-step') || {}).value) || 10;
    const currentQty = planParams?.modelPlanParamsSale?.payOrderQuantity?.toNumber();
    return renderLineGraph(container, results, {
        xOf,
        xLabel: '单量',
        stepValue: step,
        showStrip: false,
        hiddenKeys: ['growthAmount', 'growthRate', 'growthAmountRate'],
        seriesNames: SERIES_NAMES,
        xTickDecimals: 0,
        xDecimals: 0,
        currentMark: Number.isFinite(currentQty) ? { value: currentQty, label: '方案单量' } : null,
    });
}