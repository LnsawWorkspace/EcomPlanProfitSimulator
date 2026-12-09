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
import { renderVolumeGraph } from './report/volumeGraphD3.js';
import { syncShell, createBusy, syncPointHint, bindInputHints, nextPaint, renderPlanFacts } from './report/graphShell.js';
import Integer from '../../../infrastructure/Integer.js';
class PlanReportSaleGraphManager {
    #busy = null;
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
    #reportData = null;
    // 原方案（原售价 × 原单量）的利润快照，用于改价后在新曲线上标出「离原利润最近的点」
    #baselineRef = null;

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
            'volume-graph-generate-btn': 'volume-graph-generate-btn',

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
            ["volume-graph-generate-btn", () => { this.#refreshReport(); }],
        ]);

        for (const [elementKey, handler] of clickListeners) {
            this.#elements[elementKey]?.addEventListener('click', handler);
        }

        ['volume-graph-start', 'volume-graph-step', 'volume-graph-end'].forEach((id) => {
            document.getElementById(id)?.addEventListener('input', () => this.#syncPointHint());
        });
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
                        // 改价标注的基准：此刻参数还没被输入框的值改写，拿到的就是原方案（原售价 × 原单量）的利润
                        this.#baselineRef = this.#computeBaseline(this.#planParams);
                        renderPlanFacts('volume-graph-facts', this.#planParams, this.#baselineRef ? this.#baselineRef.profit : null);
                        // 修改 .main-title 下的H1的内容
                        this.#syncShell();
                        // 未必能拿到这个roi，如果拿不到, 需要直接锁定这个输入框，设置为0，并且提示用户在方案参数中设置roi才可以调整这个值
                        if (!this.#planParams.modelPlanParamsAdvertising) {
                            document.getElementById('volume-graph-roi').disabled = true;
                            // this.#showToast.error('请在方案参数中设置ROI值后再调整此值');
                        } else {
                            document.getElementById('volume-graph-roi').disabled = false;
                            document.getElementById('volume-graph-roi').value = this.#planParams.modelPlanParamsAdvertising.roi.toString();
                        }
                        document.getElementById('volume-graph-salePrice').value = this.#planParams.modelPlanParamsSale.salePrice.toString();
                        // 单量的步进必须是整数
                        document.getElementById('volume-graph-step').value = '10';
                        // 开始的单量是原先的单量-500
                        document.getElementById('volume-graph-start').value = this.#planParams.modelPlanParamsSale.payOrderQuantity.minus(new Integer(500)).toString();
                        // 结束的单量是原先的单量+500
                        document.getElementById('volume-graph-end').value = this.#planParams.modelPlanParamsSale.payOrderQuantity.plus(new Integer(500)).toString();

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
                        // 修改 .main-title 下的H1的内容
                        if (this.#planMeta && this.#planMeta.name) {
                            const titleElement = document.querySelector('.main-title');
                            if (titleElement) {
                                titleElement.textContent = `${this.#workspace.name} -> ${this.#planGroup.name} -> ${this.#planMeta.name}`;
                            }
                        }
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

    /**
     * 算「原方案」的利润（原售价 × 原单量，其余参数不动）。
     * 只在参数被输入框改写之前调用，结果留作改价后标注的基准。
     */
    #computeBaseline(planParams) {
        try {
            const clone = Entity_PlanParams.parse(planParams.toSerializable());
            const report = new SimulationCore().runSimulation(clone);
            return {
                profit: report.modelReportExt.利润.toNumber(),
                quantity: planParams.modelPlanParamsSale.payOrderQuantity.toNumber(),
                salePrice: planParams.modelPlanParamsSale.salePrice.toString(),
                roi: planParams.modelPlanParamsAdvertising ? planParams.modelPlanParamsAdvertising.roi.toString() : null,
            };
        } catch (error) {
            // 基准算不出来就不标注，不影响出图
            return null;
        }
    }

    /** 售价 / ROI 跟原方案一致时不需要标注（曲线就是原曲线） */
    #currentBaseline() {
        const base = this.#baselineRef;
        if (!base) return null;
        const sale = this.#planParams.modelPlanParamsSale.salePrice;
        const roi = this.#planParams.modelPlanParamsAdvertising ? this.#planParams.modelPlanParamsAdvertising.roi : null;
        // salePrice 在方案里是 Money、被输入框改写后是 Decimal，两者都有 toString，取数值比较即可
        const sameSale = Number(sale.toString()) === Number(base.salePrice);
        const sameRoi = ((roi === null) === (base.roi === null))
            && (roi === null || Number(roi.toString()) === Number(base.roi));
        if (sameSale && sameRoi) return null;
        return base;
    }

    #showReport() {
        if (this.#planParams.modelPlanParamsAdvertising) {
            this.#planParams.modelPlanParamsAdvertising.roi = new Decimal(document.getElementById('volume-graph-roi').value);
        }
        this.#planParams.modelPlanParamsSale.salePrice = new Decimal(document.getElementById('volume-graph-salePrice').value);
        // saleStart,必须大于0，最小0.01，
        let saleStart = new Decimal(document.getElementById('volume-graph-start').value);
        if (saleStart.lte(0)) {
            document.getElementById('volume-graph-start').value = 0;
            saleStart = new Decimal(0);
        }
        saleStart = saleStart.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('volume-graph-start').value = saleStart.toString();
        // saleStep,最小1
        let saleStep = new Decimal(document.getElementById('volume-graph-step').value);
        if (saleStep.lt(1)) {
            saleStep = new Decimal(1).toDecimalPlaces(4, Decimal.ROUND_DOWN);
            document.getElementById('volume-graph-step').value = saleStep.toString();
            this.#showToast.error('单量步长必须大于等于1');
            return;
        }
        saleStep = saleStep.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('volume-graph-step').value = saleStep.toString();
        // saleEnd,必须大于saleStart，
        let saleEnd = new Decimal(document.getElementById('volume-graph-end').value);
        if (saleEnd.lte(saleStart)) {
            document.getElementById('volume-graph-end').value = saleStart.plus(saleStep).toString();
            this.#showToast.error('单量结束值必须大于开始值');
            return;
        }
        saleEnd = saleEnd.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('volume-graph-end').value = saleEnd.toString();

        const pointCount = Math.floor(saleEnd.minus(saleStart).toNumber() / saleStep.toNumber() + 1e-9) + 1;
        if (pointCount > 1000) {
            this.#showToast.error('点位数量 ' + pointCount + ' 超过上限 1000，请缩小单量范围或加大步进');
            return;
        }

        this.#setBusy(true);
        const worker = new Worker('js/planReportVolumeGraphWork.js', { type: 'module' });
        worker.onerror = () => {
            this.#setBusy(false);
            this.#showToast.error('分析图计算失败，请重试');
        };
        worker.postMessage({ saleStart: saleStart.toString(), saleEnd: saleEnd.toString(), saleStep: saleStep.toString(), planParams: this.#planParams.toSerializable() });
        worker.onmessage = async (e) => {
            // 计算完成
            worker.terminate();
            const results = [];
            for (const resultData of e.data) {
                const planReport = Entity_PlanReport.parse(resultData);
                results.push(planReport);
            }
            this.#busyControl().render();
            await nextPaint();
            this.#renderD3(results);
            this.#setBusy(false);
        };
    }
    // 页面外壳（公共实现见 report/graphShell.js）
    #syncShell() {
        syncShell({
            workspace: this.#workspace,
            planGroup: this.#planGroup,
            planMeta: this.#planMeta,
            kindLabel: '单量分析图',
        });
    }

    #busyControl() {
        if (!this.#busy) {
            this.#busy = createBusy({ loadingId: 'volume-graph-loading', buttonId: 'volume-graph-generate-btn' });
        }
        return this.#busy;
    }

    #setBusy(busy) {
        this.#busyControl().set(busy);
    }

    #syncPointHint() {
        syncPointHint({
            hintId: 'volume-graph-points',
            axes: [['volume-graph-start', 'volume-graph-step', 'volume-graph-end']],
            limit: 1000,
            unit: '个点',
        });
    }
    // D3 渲染 + 发布 __ecomplan.graph（series 与该页 ECharts 版一致）
    #renderD3(results) {
        const container = document.getElementById('volume-graph-container-d3');
        if (!container) return;
        const baseline = this.#currentBaseline();
        const built = renderVolumeGraph(container, results, this.#planParams, baseline);
        if (!built || !built.x || !built.x.length) return;

        const graph = { type: 'line', x: built.x, series: built.series };
        // 原方案利润基准：仅当售价/ROI 改过、图上画了标注时带上，供只读接口核对
        if (baseline) {
            graph.baseline = { profit: baseline.profit, quantity: baseline.quantity, salePrice: baseline.salePrice, roi: baseline.roi };
        }
        const s0 = (graph.series[0] && graph.series[0].data) || [0];
        const profitSeries = graph.series.find((s) => s.name === '利润') || { data: [0] };
        const pd = profitSeries.data;
        const graphFingerprint = 'line:' + graph.x.length + ':' + graph.x[0] + ':' + graph.x[graph.x.length - 1]
            + ':' + s0[0] + ':' + s0[s0.length - 1] + ':' + pd[0] + ':' + pd[pd.length - 1];
        graph.scanInputs = {};
        ['volume-graph-roi', 'volume-graph-salePrice', 'volume-graph-start', 'volume-graph-step', 'volume-graph-end'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) graph.scanInputs[id] = el.value;
        });
        try {
            window.ecomplanDebug?.publish({ graph: graph, graphFingerprint: graphFingerprint });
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
