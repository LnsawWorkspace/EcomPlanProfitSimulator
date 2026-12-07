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
import { renderRoiGraph } from './report/roiGraphD3.js';
import { syncShell, createBusy, syncPointHint, bindInputHints, nextPaint } from './report/graphShell.js';
import { fillProfitGrowth } from './report/extendedAnalysis.js';

class PlanReportRoiGraphManager {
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

    constructor() {
        this.#initializeShowToast();
    }
    async initialize() {
        this.#initializeElements();
        this.#initializeEventListeners();
        await this.#initPlanReport();
        this.#syncPointHint();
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
            'roi-graph-generate-btn': 'roi-graph-generate-btn',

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
            ["roi-graph-generate-btn", () => { this.#refreshReport(); }],
        ]);

        for (const [elementKey, handler] of clickListeners) {
            this.#elements[elementKey]?.addEventListener('click', handler);
        }

        ['roi-graph-start', 'roi-graph-step', 'roi-graph-end'].forEach((id) => {
            document.getElementById(id)?.addEventListener('input', () => this.#syncPointHint());
        });
        this.#syncPointHint();
    }
    async #initPlanReport() {
        const urlParams = new URLSearchParams(window.location.search);
        const planId = urlParams.get('planId');
        const workspaceId = urlParams.get('workspaceId');
        const groupId = urlParams.get('groupId');
        if (!workspaceId || !groupId || !planId) { this.#hidePage(); return; }

        this.#repositoryWorkspace = new Repository_Workspace();
        await this.#repositoryWorkspace.initDatabase();
        this.#workspace = await this.#repositoryWorkspace.getWorkspaceById(workspaceId);
        if (!this.#workspace) { this.#hidePage(); return; }

        this.#repositoryPlanGroup = new Repository_PlanGroup(workspaceId);
        await this.#repositoryPlanGroup.initDatabase();
        this.#repositoryPlanMeta = new Repository_PlanMeta(workspaceId);
        await this.#repositoryPlanMeta.initDatabase();
        this.#repositoryPlanParams = new Repository_PlanParams(workspaceId);
        await this.#repositoryPlanParams.initDatabase();

        this.#planGroup = await this.#repositoryPlanGroup.getPlanGroupById(groupId);
        if (!this.#planGroup) { this.#hidePage(); return; }
        this.#planMeta = await this.#repositoryPlanMeta.getPlanMetaById(planId);
        if (!this.#planMeta) { this.#hidePage(); return; }
        this.#planParams = await this.#repositoryPlanParams.getPlanParamsById(this.#planMeta.id);
        if (!this.#planParams) { this.#hidePage(); return; }

        this.#syncShell();
        document.getElementById('roi-graph-salePrice').value = this.#planParams.modelPlanParamsSale.salePrice.toString();
        document.getElementById('roi-graph-orderQuantity').value = this.#planParams.modelPlanParamsSale.payOrderQuantity.toString();

        this.#simulationCore = new SimulationCore();
        this.#showReport();
    }

    // 重新生成前刷新一次实体，避免方案参数已改动但页面没拿到
    async #refreshReport() {
        this.#workspace = await this.#repositoryWorkspace.getWorkspaceById(this.#workspace.id);
        if (!this.#workspace) { this.#hidePage(); return; }
        this.#planGroup = await this.#repositoryPlanGroup.getPlanGroupById(this.#planGroup.id);
        if (!this.#planGroup) { this.#hidePage(); return; }
        this.#planMeta = await this.#repositoryPlanMeta.getPlanMetaById(this.#planMeta.id);
        if (!this.#planMeta) { this.#hidePage(); return; }
        this.#planParams = await this.#repositoryPlanParams.getPlanParamsById(this.#planMeta.id);
        if (!this.#planParams) { this.#hidePage(); return; }
        this.#syncShell();
        this.#syncPointHint();
        this.#showReport();
    }

    #hidePage() {
        document.body.innerHTML = '<div style="text-align:center; margin-top:50px;"><h2>方案或方案参数不存在。</h2></div>';
    }

    #showReport() {
        this.#planParams.modelPlanParamsSale.salePrice = new Decimal(document.getElementById('roi-graph-salePrice').value);
        this.#planParams.modelPlanParamsSale.payOrderQuantity = new Decimal(document.getElementById('roi-graph-orderQuantity').value);

        let roiStart = new Decimal(document.getElementById('roi-graph-start').value);
        if (roiStart.lte(0)) {
            document.getElementById('roi-graph-start').value = 0;
            roiStart = new Decimal(0);
        }
        roiStart = roiStart.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('roi-graph-start').value = roiStart.toString();

        let roiStep = new Decimal(document.getElementById('roi-graph-step').value);
        if (roiStep.lt(0.0001)) {
            roiStep = new Decimal(0.0001);
            document.getElementById('roi-graph-step').value = roiStep.toString();
            this.#showToast.error('ROI 步长必须大于等于 0.0001');
            return;
        }
        if (roiStep.gt(0.1)) {
            roiStep = new Decimal(0.1);
            document.getElementById('roi-graph-step').value = roiStep.toString();
            this.#showToast.error('ROI 步长必须小于等于 0.1');
            return;
        }
        roiStep = roiStep.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('roi-graph-step').value = roiStep.toString();

        let roiEnd = new Decimal(document.getElementById('roi-graph-end').value);
        if (roiEnd.lte(roiStart)) {
            document.getElementById('roi-graph-end').value = roiStart.plus(roiStep).toString();
            this.#showToast.error('ROI 结束值必须大于开始值');
            return;
        }
        roiEnd = roiEnd.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('roi-graph-end').value = roiEnd.toString();

        // 点位数量上限：范围 × 步进换算出的点数不得超过 1000，超出则拒绝计算
        const pointCount = Math.floor(roiEnd.minus(roiStart).toNumber() / roiStep.toNumber() + 1e-9) + 1;
        if (pointCount > 1000) {
            this.#showToast.error('点位数量 ' + pointCount + ' 超过上限 1000，请缩小 ROI 范围或加大步进');
            return;
        }

        this.#setBusy(true);
        const worker = new Worker('js/planReportRoiGraphWork.js', { type: 'module' });
        worker.onerror = () => {
            this.#setBusy(false);
            this.#showToast.error('分析图计算失败，请重试');
        };
        worker.postMessage({ roiStart: roiStart.toString(), roiEnd: roiEnd.toString(), roiStep: roiStep.toString(), planParams: this.#planParams.toSerializable() });
        worker.onmessage = async (e) => {
            worker.terminate();
            const results = [];
            for (const resultData of e.data) {
                results.push(Entity_PlanReport.parse(resultData));
            }
            fillProfitGrowth(results);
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
            kindLabel: 'ROI 分析图',
        });
    }

    #busyControl() {
        if (!this.#busy) {
            this.#busy = createBusy({ loadingId: 'roi-graph-loading', buttonId: 'roi-graph-generate-btn' });
        }
        return this.#busy;
    }

    #setBusy(busy) {
        this.#busyControl().set(busy);
    }

    #syncPointHint() {
        syncPointHint({
            hintId: 'roi-graph-points',
            axes: [['roi-graph-start', 'roi-graph-step', 'roi-graph-end']],
            limit: 1000,
            unit: '个点',
        });
    }
    // D3 渲染（report/roiGraphD3.js），并把 series 形状按原契约发布给技能侧
    #renderD3(results) {
        const container = document.getElementById('roi-graph-container-d3');
        const built = renderRoiGraph(container, results, this.#planParams);
        if (!built || !built.x || !built.x.length) return;
        const graph = { type: 'line', x: built.x, series: built.series };
        const s0 = (graph.series[0] && graph.series[0].data) || [0];
        const profitSeries = graph.series.find(s => s.name === '利润') || { data: [0] };
        const pd = profitSeries.data;
        const graphFingerprint = 'line:' + graph.x.length + ':' + graph.x[0] + ':' + graph.x[graph.x.length - 1]
            + ':' + s0[0] + ':' + s0[s0.length - 1] + ':' + pd[0] + ':' + pd[pd.length - 1];
        graph.scanInputs = {};
        ['roi-graph-start', 'roi-graph-step', 'roi-graph-end', 'roi-graph-salePrice', 'roi-graph-orderQuantity'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) graph.scanInputs[id] = el.value;
        });
        try { window.ecomplanDebug?.publish({ graph: graph, graphFingerprint: graphFingerprint }); } catch (error) { /* 观测接口异常不影响绘图 */ }
    }
}
// 页面加载完成后初始化
window.addEventListener('DOMContentLoaded', async () => {
    try {
        // 创建并初始化
        const planReportRoiGraph = new PlanReportRoiGraphManager();
        await planReportRoiGraph.initialize();

        // // 将实例暴露到全局，方便调试
        // window.planReportRoiGraph = planReportRoiGraph;
    } catch (error) {
        console.error('Failed to initialize planParams:', error);
        alert('方案报告页面初始化失败，请刷新页面重试-2');
    }
});
