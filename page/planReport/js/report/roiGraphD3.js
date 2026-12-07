/**
 * ROI 分析图入口：把 ROI 作为 X 轴交给通用折线渲染器。
 * 契约：buildSeries 输出与 ECharts 版逐字段一致的 series 形状，供发布 __ecomplan.graph。
 */
import { buildLineSeries, renderLineGraph } from './lineGraphD3.js';

const xOf = (item) => item.planParams.modelPlanParamsAdvertising.roi.toNumber();

export function buildSeries(results) {
    return buildLineSeries(results, xOf);
}

export function renderRoiGraph(container, results, planParams) {
    const step = parseFloat((document.getElementById('roi-graph-step') || {}).value) || 0.1;
    const currentRoi = planParams?.modelPlanParamsAdvertising?.roi?.toNumber();
    return renderLineGraph(container, results, {
        xOf,
        xLabel: 'ROI',
        stepValue: step,
        currentMark: Number.isFinite(currentRoi) ? { value: currentRoi, label: '方案 ROI' } : null,
    });
}