/**
 * 标签页窗口名约定：同方案的同一种页面复用同一个标签，首次打开仍会新开。
 * 参数页 ecomplan-params-<planId> / 报告页 ecomplan-report-<planId> / 图页 ecomplan-graph-<kind>-<planId>
 */
export function planWindowName(kind, planId) {
    return `ecomplan-${kind}-${planId}`;
}
