import { Model_PlanParams_Sale } from '../../../domain/plan/Model_PlanParams_Sale.js';
import { Model_PlanParams_Refund } from '../../../domain/plan/Model_PlanParams_Refund.js';
import { Model_PlanParams_Goods } from '../../../domain/plan/Model_PlanParams_Goods.js';
import { Model_PlanParams_Gift } from '../../../domain/plan/Model_PlanParams_Gift.js';

import { Model_PlanParams_Expense_PerOrder } from '../../../domain/plan/Model_PlanParams_Expense_PerOrder.js';
import { Model_PlanParams_Expense_MNPerOrder } from '../../../domain/plan/Model_PlanParams_Expense_MNPerOrder.js';
import { Model_PlanParams_Expense_Fixed } from '../../../domain/plan/Model_PlanParams_Expense_Fixed.js';

import { Model_PlanParams_Advertising } from '../../../domain/plan/Model_PlanParams_Advertising.js';

import { Entity_PlanReport } from '../../../domain/report/Entity_PlanReport.js';

import { Entity_PlanParams } from '../../../domain/plan/Entity_PlanParams.js';
import { Repository_Workspace } from '../../../repository/Repository_Workspace.js';
import { Repository_PlanGroup } from '../../../repository/Repository_PlanGroup.js';
import { Repository_PlanMeta } from '../../../repository/Repository_PlanMeta.js';
import { Repository_PlanParams } from '../../../repository/Repository_PlanParams.js';
import LnsawTool from '../../../infrastructure/utils/LnsawTool.js';
import Decimal from '../../../infrastructure/decimal.mjs';
import { SimulationCore } from "../../../service/SimulationCore.js";

import Percentage from '../../../infrastructure/Percentage.js';
import Money from '../../../infrastructure/Money.js';
import { renderHeatmap, buildHeatmapGraph } from './report/heatmapD3.js';
import { syncShell, createBusy, syncPointHint, bindModeSegments, bindInputHints, resolveTargetRange, nextPaint } from './report/graphShell.js';
import { buildSlices, workerPoolSize, runWorkerPool } from './report/workerPool.js';
class PlanReportSaleGraphManager {
    #showToast = {};
    #elements = {};

    #simulationCore = null;
    #repositoryWorkspace = null;
    #repositoryPlanGroup = null;
    #repositoryPlanMeta = null;
    #repositoryPlanParams = null;
    #workspace = null;
    #planGroup = null;
    #planMeta = null;
    #planParams = null;
    #lastResults = null;
    #profitFilter = null;
    #renderMode = 'contour';
    #busy = null;
    #reportData = null;

    constructor() {
        this.#initializeShowToast();
    }
    async initialize() {
        this.#initializeElements();
        this.#initializeEventListeners();
        await this.#initPlanReport();
        Decimal.set({ precision: 40 });
    }
    /**
     * 初始化提示信息函数
     */
    #initializeShowToast() {
        this.#showToast = {
            success: async (message, delay = 2000) => LnsawTool.showToast(message, 'success', delay),
            warning: async (message, delay = 2000) => LnsawTool.showToast(message, 'warning', delay),
            error: async (message, delay = 2000) => LnsawTool.showToast(message, 'danger', delay),
            info: async (message, delay = 2000) => LnsawTool.showToast(message, 'info', delay),
        };
    }

    /**
     * 将DOM元素转为DOM对象
     */
    #initializeElements() {
        const elements_id = {
            'roiSale-graph-generate-btn': 'roiSale-graph-generate-btn',
            'roiSale-graph-show-selected-btn': 'roiSale-graph-show-selected-btn',

        };
        const element_class = {

        };
        // 使用Object.entries和解构赋值
        for (const [key, id] of Object.entries(elements_id)) {
            this.#elements[key] = document.getElementById(id);
        }
        for (const [key, class_name] of Object.entries(element_class)) {
            this.#elements[key] = document.querySelectorAll(class_name);
        }
    }
    /**
     * 设置事件监听
     */
    #initializeEventListeners() {
        // 使用Map和forEach优化事件监听设置
        const clickListeners = new Map([
            // 没用showReport 而是用的 initPlanReport 是为了避免方案参数发生变化，因此需要重新获取方案参数
            // 不过这里需要用到url，如果url被编辑，会导致无法获取方案参数
            ["roiSale-graph-generate-btn", () => { this.#refreshReport(); }],
            ["roiSale-graph-show-selected-btn", () => { this.#applyProfitFilter(); }],
        ["roiSale-graph-clear-filter-btn", () => { this.#clearProfitFilter(); }]
        ]);

        for (const [elementKey, handler] of clickListeners) {
            this.#elements[elementKey]?.addEventListener('click', handler);
        }

        document.getElementById('roiSale-graph-target-btn')?.addEventListener('click', () => this.#applyTargetRange());
        document.getElementById('roiSale-graph-show-selected-btn')?.addEventListener('click', () => this.#applyProfitFilter());
        document.getElementById('roiSale-graph-clear-filter-btn')?.addEventListener('click', () => this.#clearProfitFilter());

        bindModeSegments({
            containerId: 'roiSale-graph-modes',
            current: this.#renderMode,
            onSelect: (mode) => {
                this.#renderMode = mode;
                if (this.#lastResults) this.#renderD3(this.#lastResults);
            },
        });

        bindInputHints(
            ['sale-graph-start', 'sale-graph-step', 'sale-graph-end', 'roi-graph-start', 'roi-graph-step', 'roi-graph-end'],
            () => this.#syncPointHint(),
        );
    }
    /**
     * 初始化方案报告
     */
    async #initPlanReport() {
        //从url获取planId参数
        const urlParams = new URLSearchParams(window.location.search);
        const planId = urlParams.get('planId');
        const workspaceId = urlParams.get('workspaceId');
        const groupId = urlParams.get('groupId');
        if (workspaceId === undefined || workspaceId === null || workspaceId === ''
            || groupId === undefined || groupId === null || groupId === ''
            || planId === undefined || planId === null || planId === ''
        ) { this.#hidePage(); return; }
        this.#repositoryWorkspace = new Repository_Workspace();
        await this.#repositoryWorkspace.initDatabase();
        this.#workspace = await this.#repositoryWorkspace.getWorkspaceById(workspaceId);
        if (this.#workspace) {
            // 注意 repositoryPlanGroup, repositoryPlanMeta 和 repositoryPlanParams 用的是同一个链接，都是 workspaceId 对应的链接。 workspaceId 是库的名称。
            this.#repositoryPlanGroup = new Repository_PlanGroup(workspaceId);
            await this.#repositoryPlanGroup.initDatabase();
            this.#repositoryPlanMeta = new Repository_PlanMeta(workspaceId);
            await this.#repositoryPlanMeta.initDatabase();
            this.#repositoryPlanParams = new Repository_PlanParams(workspaceId);
            await this.#repositoryPlanParams.initDatabase();
            this.#planGroup = await this.#repositoryPlanGroup.getPlanGroupById(groupId);
            if (this.#planGroup) {
                this.#planMeta = await this.#repositoryPlanMeta.getPlanMetaById(planId);
                if (this.#planMeta) {
                    this.#planParams = await this.#repositoryPlanParams.getPlanParamsById(this.#planMeta.id);
                    if (this.#planParams) {
                        // 修改 .main-title 下的H1的内容
                        this.#syncShell();
                        // 设置页面销量
                        document.getElementById('volume-graph').value = this.#planParams.modelPlanParamsSale.payOrderQuantity.toString();

                        // 售价从原先的0.5开始，结束值为最初售价的1.5倍
                        const initialSale = this.#planParams.modelPlanParamsSale.salePrice.toNumber();
                        document.getElementById('sale-graph-start').value = Math.max(0.01, initialSale * 0.5).toFixed(0);
                        document.getElementById('sale-graph-end').value = Math.max(0.01, initialSale * 1.5).toFixed(0);
                        let saleStep = 0.01;
                        // 根据结束售价的大小调整步长，确保图表有足够的点，但又不会过多导致计算过慢，通常控制在1000个点以内
                        // 另外售价通常大于1元，然后结束的售价可能是几百元甚至几千元，所以步长不能太小，否则点太多了
                        const maxPoints = 100;
                        const range = Math.max(0.01, initialSale * 2) - 1;
                        saleStep = range / maxPoints;
                        // saleStep 必须是0.1、0.2、0.5、1、2、5等这种形式，不能是任意小数，否则图表的X轴标签会非常难看
                        // 所以要对计算出的 saleStep 进行调整，调整为最接近的 1*10^n、2*10^n 或 5*10^n 的形式
                        const magnitude = Math.pow(10, Math.floor(Math.log10(saleStep)));
                        const normalizedStep = saleStep / magnitude;
                        let adjustedStep;
                        if (normalizedStep <= 1) {
                            adjustedStep = 1 * magnitude;
                        } else if (normalizedStep <= 2) {
                            adjustedStep = 2 * magnitude;
                        } else if (normalizedStep <= 5) {
                            adjustedStep = 5 * magnitude;
                        } else if (normalizedStep <= 10) {
                            adjustedStep = 10 * magnitude;
                        } else if (normalizedStep <= 20) {
                            adjustedStep = 20 * magnitude;
                        } else if (normalizedStep <= 50) {
                            adjustedStep = 50 * magnitude;
                        } else {
                            adjustedStep = 100 * magnitude;
                        }
                        document.getElementById('sale-graph-step').value = adjustedStep.toString();

                        // ROI的起始值为原先ROI的0.5，结束值为原先ROI的1.5，步长为0.1。
                        document.getElementById('roi-graph-start').value = Math.max(0, this.#planParams.modelPlanParamsAdvertising.roi.times(0.5)).toFixed(2);
                        document.getElementById('roi-graph-end').value = Math.max(0, this.#planParams.modelPlanParamsAdvertising.roi.times(1.5)).toFixed(2);
                        document.getElementById('roi-graph-step').value = 0.1;

                        this.#simulationCore = new SimulationCore();
                        this.#syncPointHint();
                        this.#showReport();
                    } else {
                        this.#hidePage();
                    }
                } else {
                    this.#hidePage();
                }
            } else {
                this.#hidePage();
            }
        } else {
            this.#hidePage();
        }
    }

    async #refreshReport() {
        this.#workspace = await this.#repositoryWorkspace.getWorkspaceById(this.#workspace.id);
        if (this.#workspace) {
            this.#planGroup = await this.#repositoryPlanGroup.getPlanGroupById(this.#planGroup.id);
            if (this.#planGroup) {
                this.#planMeta = await this.#repositoryPlanMeta.getPlanMetaById(this.#planMeta.id);
                if (this.#planMeta) {
                    this.#planParams = await this.#repositoryPlanParams.getPlanParamsById(this.#planMeta.id);
                    if (this.#planParams) {
                        this.#syncShell();
                        // 修改 .main-title 下的H1的内容
                        this.#syncPointHint();
                        this.#showReport();
                    } else {
                        this.#hidePage();
                    }
                } else {
                    this.#hidePage();
                }
            } else {
                this.#hidePage();
            }
        } else {
            this.#hidePage();
        }
    }
    #hidePage() {
        // 隐藏整个页面，提示该方案不存在。
        document.body.innerHTML = '<div style="text-align:center; margin-top:50px;"><h2>方案或方案参数不存在。</h2></div>';
    }

    #showReport() {
        // 直接修改销量，不用传递了
        this.#planParams.modelPlanParamsSale.payOrderQuantity = new Decimal(document.getElementById('volume-graph').value);
        // saleStart,必须大于0，最小0.01，
        let saleStart = new Decimal(document.getElementById('sale-graph-start').value);
        if (saleStart.lte(0)) {
            document.getElementById('sale-graph-start').value = 0;
            saleStart = new Decimal(0);
        }
        saleStart = saleStart.toDecimalPlaces(2, Decimal.ROUND_DOWN);
        document.getElementById('sale-graph-start').value = saleStart.toString();
        // saleStep,最小0.01
        let saleStep = new Decimal(document.getElementById('sale-graph-step').value);
        if (saleStep.lt(0.0001)) {
            saleStep = new Decimal(0.0001).toDecimalPlaces(4, Decimal.ROUND_DOWN);
            document.getElementById('sale-graph-step').value = saleStep.toString();
            this.#showToast.error('销售步长必须大于等于0.0001');
            return;
        }
        saleStep = saleStep.toDecimalPlaces(2, Decimal.ROUND_DOWN);
        document.getElementById('sale-graph-step').value = saleStep.toString();
        // saleEnd,必须大于saleStart，
        let saleEnd = new Decimal(document.getElementById('sale-graph-end').value);
        if (saleEnd.lte(saleStart)) {
            document.getElementById('sale-graph-end').value = saleStart.plus(saleStep).toString();
            this.#showToast.error('销售结束值必须大于开始值');
            return;
        }
        saleEnd = saleEnd.toDecimalPlaces(2, Decimal.ROUND_UP);
        document.getElementById('sale-graph-end').value = saleEnd.toString();

        // 获取Roi相关数据
        let RoiStart = new Decimal(document.getElementById('roi-graph-start').value);
        if (RoiStart.lte(0)) {
            document.getElementById('roi-graph-start').value = 0;
            RoiStart = new Decimal(0);
        }
        RoiStart = RoiStart.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('roi-graph-start').value = RoiStart.toString();
        let RoiStep = new Decimal(document.getElementById('roi-graph-step').value);
        if (RoiStep.lte(0)) {
            document.getElementById('roi-graph-step').value = 0.1;
            RoiStep = new Decimal(0.1);
        }
        RoiStep = RoiStep.toDecimalPlaces(4, Decimal.ROUND_CEIL);
        document.getElementById('roi-graph-step').value = RoiStep.toString();
        let RoiEnd = new Decimal(document.getElementById('roi-graph-end').value);
        if (RoiEnd.lte(RoiStart)) {
            document.getElementById('roi-graph-end').value = RoiStart.plus(RoiStep).toString();
            this.#showToast.error('ROI结束值必须大于开始值');
            return;
        }
        RoiEnd = RoiEnd.toDecimalPlaces(4, Decimal.ROUND_UP);

        const xCount = Math.floor(RoiEnd.minus(RoiStart).toNumber() / RoiStep.toNumber() + 1e-9) + 1;
        const yCount = Math.floor(saleEnd.minus(saleStart).toNumber() / saleStep.toNumber() + 1e-9) + 1;
        if (xCount * yCount > 10000) {
            this.#showToast.error('格子数量 ' + xCount + ' × ' + yCount + ' = ' + (xCount * yCount) + ' 超过上限 10000，请加大步进或缩小范围');
            return;
        }


        this.#setBusy(true);
        const saleCount = Math.floor(saleEnd.minus(saleStart).toNumber() / saleStep.toNumber() + 1e-9) + 1;
        const slices = buildSlices(saleStart, saleStep, saleCount, workerPoolSize());
        const planParamsDto = this.#planParams.toSerializable();
        runWorkerPool({
            workerUrl: 'js/planReportRoiSaleGraphWork.js',
            slices,
            buildMessage: (slice) => ({
                saleStart: slice.start,
                saleEnd: slice.end,
                saleStep: saleStep.toString(),
                roiStart: RoiStart.toString(),
                roiEnd: RoiEnd.toString(),
                roiStep: RoiStep.toString(),
                planParams: planParamsDto,
            }),
            onProgress: (ratio) => this.#setProgress(ratio),
        }).then(async (rows) => {
            const results = rows.map((resultData) => Entity_PlanReport.parse(resultData));
            this.#busyControl().render();
            await nextPaint();
            this.#renderD3(results);
            this.#setBusy(false);
        }).catch((error) => {
            console.error('分析图计算失败：', error);
            this.#setBusy(false);
            this.#showToast.error('分析图计算失败，请重试');
        });
    }
    // 页面外壳（公共实现见 report/graphShell.js）
    #syncShell() {
        syncShell({
            workspace: this.#workspace,
            planGroup: this.#planGroup,
            planMeta: this.#planMeta,
            kindLabel: 'ROI × 售价 分析图',
        });
    }

    #busyControl() {
        if (!this.#busy) {
            this.#busy = createBusy({ loadingId: 'roiSale-graph-loading', buttonId: 'roiSale-graph-generate-btn' });
        }
        return this.#busy;
    }

    #setBusy(busy) {
        this.#busyControl().set(busy);
    }

    #setProgress(ratio) {
        this.#busyControl().progress(ratio);
    }

    #syncPointHint() {
        syncPointHint({
            hintId: 'roiSale-graph-points',
            axes: [
                ['roi-graph-start', 'roi-graph-step', 'roi-graph-end'],
                ['sale-graph-start', 'sale-graph-step', 'sale-graph-end'],
            ],
            limit: 10000,
            unit: '格',
        });
    }
    // 按利润区间筛选：区间外格子变灰，不重新计算只重绘
    #applyProfitFilter() {
        const minEl = document.getElementById('min-profit');
        const maxEl = document.getElementById('max-profit');
        const min = parseFloat(minEl ? minEl.value : '');
        const max = parseFloat(maxEl ? maxEl.value : '');
        if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
            this.#showToast.error('请输入有效的最小利润 / 最大利润区间');
            return;
        }
        this.#profitFilter = { min, max };
        if (this.#lastResults) this.#renderD3(this.#lastResults);
        this.#showToast.success('已只显示利润 ' + min + ' ~ ' + max + ' 的格子');
    }

    // 点选某个格子：把它 ± 容差范围内的格子一起筛出来
    #pickSimilar(profit) {
        const tolEl = document.getElementById('roiSale-graph-tolerance');
        const tol = parseFloat(tolEl ? tolEl.value : '');
        if (!Number.isFinite(tol) || tol <= 0) {
            this.#showToast.error('请先填写点选容差（例如 1000）');
            return;
        }
        const min = profit - tol;
        const max = profit + tol;
        document.getElementById('min-profit').value = Math.round(min);
        document.getElementById('max-profit').value = Math.round(max);
        this.#profitFilter = { min, max };
        if (this.#lastResults) this.#renderD3(this.#lastResults);
    }

    // 按「目标利润 ± 容差」框选：直接算出区间并应用
    #applyTargetRange() {
        const range = resolveTargetRange('roiSale-graph-target', 'roiSale-graph-tolerance');
        if (!range) {
            this.#showToast.error('请填写目标利润，且点选容差要大于 0');
            return;
        }
        document.getElementById('min-profit').value = Math.round(range.min);
        document.getElementById('max-profit').value = Math.round(range.max);
        this.#profitFilter = range;
        if (this.#lastResults) this.#renderD3(this.#lastResults);
    }

    // 清空利润区间筛选：恢复全部格子显示
    #clearProfitFilter() {
        this.#profitFilter = null;
        const minEl = document.getElementById('min-profit');
        const maxEl = document.getElementById('max-profit');
        if (minEl) minEl.value = '';
        if (maxEl) maxEl.value = '';
        if (this.#lastResults) this.#renderD3(this.#lastResults);
        this.#showToast.info('已清空利润区间，恢复全部显示');
    }

    // D3 热力图渲染 + 发布 __ecomplan.graph（type: heatmap）
    #renderD3(results) {
        const container = document.getElementById('roiSale-graph-container-d3');
        if (!container) return;

        const xOf = (item) => item.planParams.modelPlanParamsAdvertising.roi.toNumber();
        const yOf = (item) => item.planParams.modelPlanParamsSale.salePrice.toNumber();
        const xs = [...new Set(results.map(xOf))].sort((a, b) => a - b);
        const ys = [...new Set(results.map(yOf))].sort((a, b) => a - b);

        const cells = results.map((item) => ({
            x: xOf(item),
            y: yOf(item),
            profit: item.modelReportExt.利润.toNumber(),
            profitRate: item.modelReportExt.利润率?.toNumber?.(),
            costProfitRate: item.modelReportExt.资本回报率?.toNumber?.(),
        }));

        const roiNow = this.#planParams?.modelPlanParamsAdvertising?.roi?.toNumber?.();
        const priceNow = this.#planParams?.modelPlanParamsSale?.salePrice?.toNumber?.();
        const currentMark = (Number.isFinite(roiNow) && Number.isFinite(priceNow))
            ? { x: roiNow, y: priceNow, label: '当前方案' }
            : null;

        this.#lastResults = results;
        renderHeatmap(container, {
            xLabel: 'ROI',
            yLabel: '售价',
            xs, ys, cells, currentMark,
            xDecimals: 1,
            yDecimals: 0,
            filter: this.#profitFilter,
            mode: this.#renderMode,
            onPick: (profit) => this.#pickSimilar(profit),
        });

        const graph = buildHeatmapGraph(results, { xOf, yOf });
        graph.scanInputs = {};
        ['volume-graph', 'sale-graph-start', 'sale-graph-step', 'sale-graph-end', 'roi-graph-start', 'roi-graph-step', 'roi-graph-end'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) graph.scanInputs[id] = el.value;
        });
        const fc = graph.cells[0] || [0, 0, 0];
        const mc = graph.cells[Math.floor(graph.cells.length / 2)] || [0, 0, 0];
        const lc = graph.cells[graph.cells.length - 1] || [0, 0, 0];
        const fingerprint = 'heatmap:' + graph.cells.length + ':' + fc[2] + ':' + mc[2] + ':' + lc[2] + ':' + graph.y[0] + ':' + graph.y[graph.y.length - 1];
        try {
            window.ecomplanDebug?.publish({ graph: graph, graphFingerprint: fingerprint });
        } catch (error) {
            /* 观测接口异常不影响绘图 */
        }
    }

}
// 页面加载完成后初始化
window.addEventListener('DOMContentLoaded', async () => {
    try {
        // 创建并初始化
        const planReportRoiGraph = new PlanReportSaleGraphManager();
        await planReportRoiGraph.initialize();

        // // 将实例暴露到全局，方便调试
        // window.planReportRoiGraph = planReportRoiGraph;
    } catch (error) {
        console.error('Failed to initialize planParams:', error);
        alert('方案报告页面初始化失败，请刷新页面重试-2');
    }
});
