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
import { renderSaleGraph } from './report/saleGraphD3.js';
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
            'sale-graph-generate-btn': 'sale-graph-generate-btn',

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
            ["sale-graph-generate-btn", () => { this.#refreshReport(); }],
        ]);

        for (const [elementKey, handler] of clickListeners) {
            this.#elements[elementKey]?.addEventListener('click', handler);
        }

        ['sale-graph-start', 'sale-graph-step', 'sale-graph-end'].forEach((id) => {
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
                        // 修改 .main-title 下的H1的内容
                        this.#syncShell();
                        // 未必能拿到这个roi，如果拿不到, 需要直接锁定这个输入框，设置为0，并且提示用户在方案参数中设置roi才可以调整这个值
                        if (!this.#planParams.modelPlanParamsAdvertising) {
                            document.getElementById('sale-graph-roi').disabled = true;
                            // this.#showToast.error('请在方案参数中设置ROI值后再调整此值');
                        } else {
                            document.getElementById('sale-graph-roi').disabled = false;
                            document.getElementById('sale-graph-roi').value = this.#planParams.modelPlanParamsAdvertising.roi.toString();
                        }
                        document.getElementById('sale-graph-orderQuantity').value = this.#planParams.modelPlanParamsSale.payOrderQuantity.toString();

                        const initialSale = this.#planParams.modelPlanParamsSale.salePrice.toNumber();
                        // 开始 = 原先售价的0.5倍，结束 = 原先售价的1.5倍
                        document.getElementById('sale-graph-start').value = Math.max(0.01, initialSale * 0.5).toString();
                        document.getElementById('sale-graph-end').value = Math.max(0.01, initialSale * 1.5).toString();
                        let saleStep = 0.01;
                        // 根据结束售价的大小调整步长，确保图表有足够的点，但又不会过多导致计算过慢，通常控制在1000个点以内
                        // 另外售价通常大于1元，然后结束的售价可能是几百元甚至几千元，所以步长不能太小，否则点太多了
                        const maxPoints = 1000;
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
                        } else {
                            adjustedStep = 10 * magnitude;
                        }
                        document.getElementById('sale-graph-step').value = adjustedStep.toString();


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

    #showReport() {
        // this.Echarts.Loading();   // ECharts 加载态已停用（保留代码）
        if (this.#planParams.modelPlanParamsAdvertising) {
            this.#planParams.modelPlanParamsAdvertising.roi = new Decimal(document.getElementById('sale-graph-roi').value);
        }
        this.#planParams.modelPlanParamsSale.payOrderQuantity = new Decimal(document.getElementById('sale-graph-orderQuantity').value);
        // saleStart,必须大于0，最小0.01，
        let saleStart = new Decimal(document.getElementById('sale-graph-start').value);
        if (saleStart.lte(0)) {
            document.getElementById('sale-graph-start').value = 0;
            saleStart = new Decimal(0);
        }
        saleStart = saleStart.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('sale-graph-start').value = saleStart.toString();
        // saleStep,最小0.01
        let saleStep = new Decimal(document.getElementById('sale-graph-step').value);
        if (saleStep.lt(0.0001)) {
            saleStep = new Decimal(0.0001).toDecimalPlaces(4, Decimal.ROUND_DOWN);
            document.getElementById('sale-graph-step').value = saleStep.toString();
            this.#showToast.error('销售步长必须大于等于0.0001');
            return;
        }
        saleStep = saleStep.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('sale-graph-step').value = saleStep.toString();
        // saleEnd,必须大于saleStart，
        let saleEnd = new Decimal(document.getElementById('sale-graph-end').value);
        if (saleEnd.lte(saleStart)) {
            document.getElementById('sale-graph-end').value = saleStart.plus(saleStep).toString();
            this.#showToast.error('销售结束值必须大于开始值');
            return;
        }
        saleEnd = saleEnd.toDecimalPlaces(4, Decimal.ROUND_DOWN);
        document.getElementById('sale-graph-end').value = saleEnd.toString();

        const pointCount = Math.floor(saleEnd.minus(saleStart).toNumber() / saleStep.toNumber() + 1e-9) + 1;
        if (pointCount > 1000) {
            this.#showToast.error('点位数量 ' + pointCount + ' 超过上限 1000，请缩小售价范围或加大步进');
            return;
        }

        this.#setBusy(true);
        const worker = new Worker('js/planReportSaleGraphWork.js', { type: 'module' });
        worker.onerror = () => {
            this.#setBusy(false);
            this.#showToast.error('分析图计算失败，请重试');
        };
        worker.postMessage({ saleStart: saleStart.toString(), saleEnd: saleEnd.toString(), saleStep: saleStep.toString(), planParams: this.#planParams.toSerializable() });
        worker.onmessage = (e) => {
            // 计算完成
            worker.terminate();
            this.#setBusy(false);
            const results = [];
            for (const resultData of e.data) {
                const planReport = Entity_PlanReport.parse(resultData);
                results.push(planReport);
            }
            this.Echarts.ExtendedAnalysis.intervalOrderProfitDemandDecrease(results);
            // this.Echarts.init(results);   // ECharts 渲染已停用（代码保留）
            this.#renderD3(results);
        };
    }
    // 页面外壳：面包屑 / 方案名 / 标签页标题 / 顶栏链接（6 个图页共用同一套）
    #syncShell() {
        if (!this.#planMeta || !this.#workspace || !this.#planGroup) return;
        const crumbs = document.querySelector('.main-title');
        if (crumbs) {
            crumbs.textContent = `${this.#workspace.name} / ${this.#planGroup.name} / ${this.#planMeta.name}`;
        }
        const nameEl = document.getElementById('graph-plan-name');
        if (nameEl) nameEl.textContent = this.#planMeta.name;
        document.title = `${this.#planMeta.name} - 售价分析图`;
        const reportLink = document.getElementById('appbar-report-link');
        if (reportLink) {
            reportLink.setAttribute('href', `/page/planReport/planReport.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`);
        }
        const wsName = document.getElementById('current-workspace-name');
        if (wsName) wsName.textContent = this.#workspace.name;
    }

    // 生成按钮与图表遮罩的忙碌态
    #setBusy(busy) {
        const loading = document.getElementById('sale-graph-loading');
        if (loading) loading.hidden = !busy;

        const btn = document.getElementById('sale-graph-generate-btn');
        if (!btn) return;
        btn.classList.toggle('is-busy', busy);
        const text = btn.querySelector('.gb-go-text');
        if (text) text.textContent = busy ? '计算中…' : '重新生成分析图';
    }

    // 参数条上的点位数量提示：按 结束 − 开始 ÷ 步进 估算，超过 1000 标红
    #syncPointHint() {
        const hint = document.getElementById('sale-graph-points');
        if (!hint) return;
        const start = parseFloat(document.getElementById('sale-graph-start').value);
        const end = parseFloat(document.getElementById('sale-graph-end').value);
        const step = parseFloat(document.getElementById('sale-graph-step').value);
        if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(step) || step <= 0 || end <= start) {
            hint.textContent = '—';
            hint.classList.remove('is-over');
            return;
        }
        const count = Math.floor((end - start) / step + 1e-9) + 1;
        hint.textContent = '共 ' + count + ' 个点' + (count > 1000 ? '（超上限 1000）' : '');
        hint.classList.toggle('is-over', count > 1000);
    }

    // D3 渲染 + 发布 __ecomplan.graph（形状与 ECharts 版一致）
    #renderD3(results) {
        const container = document.getElementById('sale-graph-container-d3');
        if (!container) return;
        const built = renderSaleGraph(container, results, this.#planParams);
        if (!built || !built.x || !built.x.length) return;

        const graph = { type: 'line', x: built.x, series: built.series };
        const s0 = (graph.series[0] && graph.series[0].data) || [0];
        const profitSeries = graph.series.find((s) => s.name === '利润') || { data: [0] };
        const pd = profitSeries.data;
        const graphFingerprint = 'line:' + graph.x.length + ':' + graph.x[0] + ':' + graph.x[graph.x.length - 1]
            + ':' + s0[0] + ':' + s0[s0.length - 1] + ':' + pd[0] + ':' + pd[pd.length - 1];
        graph.scanInputs = {};
        ['sale-graph-roi', 'sale-graph-orderQuantity', 'sale-graph-start', 'sale-graph-step', 'sale-graph-end'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) graph.scanInputs[id] = el.value;
        });
        try {
            window.ecomplanDebug?.publish({ graph: graph, graphFingerprint: graphFingerprint });
        } catch (error) {
            /* 观测接口异常不影响绘图 */
        }
    }

    Echarts = {
        ExtendedAnalysis: {
            intervalOrderProfitDemandDecrease: function (data) {
                // 先创建一个EchartsExt对象，用于存放扩展分析的结果
                data.EchartsExt = {};
                // 初始化利润增长率区间的下标，-1表示还没有找到这个区间的下标
                data.EchartsExt.intervalOrderProfitDemandDecrease = {
                    利润增长率0: -1,
                    利润增长率2: -1,
                    利润增长率4: -1,
                    利润增长率6: -1,
                    利润增长率8: -1,
                    利润增长率10: -1,
                };
                for (let i = 0; i < data.length; i++) {
                    if (i === 0) {
                        data[i].modelReportExt.利润增长金额 = new Money(0, 4);
                        data[i].modelReportExt.利润增长率 = new Percentage(0, 8);
                    } else {
                        data[i].modelReportExt.利润增长金额 = data[i].modelReportExt.利润.minus(data[i - 1].modelReportExt.利润);
                        data[i].modelReportExt.利润增长率 = new Percentage(Math.abs(data[i].modelReportExt.利润.minus(data[i - 1].modelReportExt.利润).dividedBy(data[i - 1].modelReportExt.利润).toString(), 8));
                    }
                }
            },
            /**
             * 将数组重采样，使得结果看起来像是用 targetStep 步进生成的
             * @param {Array<number>} arr - 原始数组
             * @param {number} start - 起始值
             * @param {number} end - 结束值
             * @param {number} step - 原始步进 (0.0001 ~ 1)
             * @param {number} targetStep - 目标步进，默认 0.1
             * @returns {Array<number>} 重采样后的数组
             */
            resampleToStep: function (arr, step, targetStep = 0.1) {
                if (!Array.isArray(arr) || arr.length === 0) {
                    return [];
                }

                const n = arr.length;
                if (n === 1) {
                    return [arr[0]];
                }

                // 假设开始0，结束9.9，步进0.1，理论上是100个点，也就是100个下标。
                // 假设实际步进是0.03，那么理论上一共是300个点，也就是300个下标。
                // 相当于 300/100=3，也就是每3个点取一个点，取300个点中的第0、3、6、9...这些点，直到300这个点。
                // 那么，同时也相当于是 0.03/0.01=3，那么相当于我们不需要开始和结束这俩个参数。
                // 但假如实际步进是0.033，那么0.033/0.01=3.3。
                // 但是下标都是整数,所以，使用四舍五入取整，也就是 Math.round(3.3)=3，那么相当于每3个点取一个点，取300个点中的第0、3、6、9...这些点，直到300这个点。
                // 但是如果实际步进是0.037，那么0.037/0.01=3.7，那么 Math.round(3.7)=4，那么相当于每4个点取一个点，取300个点中的第0、4、8、12...这些点，直到300这个点。
                // 这样就能保证不管实际步进是多少，我们都能大致按照目标步进来取点了。
                // 最后一个点，一定是结束点，也就是下标为n-1的点，无论步进如何，都要取这个点。
                const stepRatio = Math.round(targetStep / step);
                console.log(`resampleToStep: step=${step}, targetStep=${targetStep}, stepRatio=${stepRatio}, originalLength=${n}`);
                if (stepRatio <= 1) {
                    // 如果步进已经小于等于目标步进了，就不需要重采样了，直接返回原数组，并且把每个点都加上它的下标，变成二维数组，这样在visualMap中就能用到这些下标来设置颜色了。
                    const resampled = [];
                    for (let i = 0; i < n; i++) {
                        resampled.push([arr[i], i]);
                    }
                    return resampled;
                }

                // resampled是二维数组，除了要记录取的点的值，还要记录取的点的下标，这样才能在visualMap中用到这些下标来设置颜色。
                const resampled = [];
                for (let i = 0; i < n; i += stepRatio) {
                    resampled.push([arr[i], i]);
                }
                if (resampled[resampled.length - 1][0] !== arr[n - 1]) {
                    resampled.push([arr[n - 1], n - 1]);
                }
                return resampled;
            }
        },
        ECharts: null,
        // 这个方法是干嘛的，忘记了？
        // 计算R平方，oldY是真实值，newY是预测值
        computeRSquaredFromY(oldY, newY) {
            if (!Array.isArray(oldY) || !Array.isArray(newY) ||
                oldY.length !== newY.length || oldY.length === 0) {
                throw new Error('oldY 和 newY 必须是等长非空数组');
            }
            const n = oldY.length;
            const meanY = oldY.reduce((sum, y) => sum + y, 0) / n;
            const ssTot = oldY.reduce((sum, y) => sum + Math.pow(y - meanY, 2), 0);
            const ssRes = oldY.reduce((sum, y, i) => sum + Math.pow(y - newY[i], 2), 0);
            return 1 - ssRes / ssTot;

            // const rSquared = this.computeRSquaredFromY(
            //     data.map(item => item.modelReportExt.利润.toNumber()),
            //     lh.points.map(point => point[1])
            // );

            // const lh = ecStat.regression('polynomial', data.map(item => [
            //     item.planParams.modelPlanParamsAdvertising.roi.toNumber(),
            //     item.modelReportExt.利润.toNumber()
            // ]));
        },
        legend: {
            type: "plain",
            width: "100%",
            top: "0%",
            data: [
                '利润',
                '利润率',
                '成本利润率',
                '推广回报率',
                '利润增长金额',
                '利润增长率',
            ],
            selected: {
                '利润': true,
                '利润率': false,
                '成本利润率': false,
                '推广回报率': false,
                '利润增长金额': false,
                '利润增长率': true,
            }
        },
        legendAdd: function (data) {
            // 如果广告名称不在 legend.data 中，则添加
            const adName = "广告：" + data[0].modelReportAdvertising.广告名称;
            if (!this.legend.data.includes(adName)) {
                this.legend.data.push(adName);
                this.legend.selected[adName] = false; // 默认不选中
            }
        },
        series: function (data) {
            const s = [
                {
                    name: '利润',
                    type: 'line',
                    smooth: true,
                    data: data.map(item => item.modelReportExt.利润.toNumber()),
                    tooltip: { // 单独配置该系列的tooltip
                        valueFormatter: function (value) {
                            const v = new Money(value, 4);
                            v.options.suffix = ' 元';
                            return v.toLocaleFixed(2) + v.options.suffix;
                        },
                    },
                },
                {
                    name: "广告：" + data[0].modelReportAdvertising.广告名称,
                    type: 'line',
                    smooth: true,
                    data: data.map(item => item.modelReportAdvertising.广告费用_有效成本.toNumber()),
                    tooltip: { // 单独配置该系列的tooltip
                        valueFormatter: function (value) {
                            const v = new Money(value, 4);
                            v.options.suffix = ' 元';
                            return v.toLocaleFixed(2) + v.options.suffix;
                        },
                    },
                },
                {
                    name: '利润率',
                    type: 'line',
                    smooth: true,
                    data: data.map(item => item.modelReportExt.利润率.toNumber()),
                    tooltip: { // 单独配置该系列的tooltip
                        valueFormatter: function (value) {
                            return new Percentage(value).toPercentString(2);
                        },
                    },
                    yAxisIndex: 1, // 使用右侧的Y轴
                },
                {
                    name: '成本利润率',
                    type: 'line',
                    smooth: true,
                    data: data.map(item => item.modelReportExt.资本回报率.toNumber()),
                    tooltip: { // 单独配置该系列的tooltip
                        valueFormatter: function (value) {
                            return new Percentage(value).toPercentString(2);
                        },
                    },
                    yAxisIndex: 1, // 使用右侧的Y轴
                },
                {
                    name: '推广回报率',
                    type: 'line',
                    smooth: true,
                    data: data.map(item => item.modelReportExt.推广回报率.toNumber()),
                    tooltip: { // 单独配置该系列的tooltip
                        valueFormatter: function (value) {
                            return new Percentage(value).toPercentString(2);
                        },
                    },
                    yAxisIndex: 1, // 使用右侧的Y轴
                },
                {
                    name: '利润增长率',
                    type: 'line',
                    smooth: true,
                    data: data.map(item => item.modelReportExt.利润增长率.toNumber()),
                    tooltip: { // 单独配置该系列的tooltip
                        valueFormatter: function (value) {
                            return new Percentage(value).toPercentString(2);
                        },
                    },
                    yAxisIndex: 1, // 使用右侧的Y轴
                },
                {
                    name: '利润增长金额',
                    type: 'line',
                    smooth: true,
                    data: data.map(item => item.modelReportExt.利润增长金额.toNumber()),
                    tooltip: { // 单独配置该系列的tooltip
                        valueFormatter: function (value) {
                            const v = new Money(value, 4);
                            v.options.suffix = ' 元';
                            return v.toLocaleFixed(2) + v.options.suffix;
                        },
                    },
                    yAxisIndex: 1, // 使用右侧的Y轴
                },
                // {
                //     name: '运费',
                //     type: 'line',
                //     smooth: true,
                //     data: data.map(item => {
                //         const shippingExpense = item.modelreportEnpensePerOrder.明细.find(expense =>
                //             expense.费用名称 === "运费"
                //         );
                //         return shippingExpense ? shippingExpense.费用成本_有效成本.toNumber() : 0;
                //     }),
                //     tooltip: { // 单独配置该系列的tooltip
                //         valueFormatter: function (value) {
                //             const v = new Money(value, 4);
                //             v.options.suffix = ' 元';
                //             return v.toLocaleFixed(2) + v.options.suffix;
                //         },
                //     },
                // },
            ];
            return s;
        },
        init: function (data) {
            // 基于准备好的dom，初始化echarts实例
            const that = this;
            echarts.registerTransform(ecStat.transform.histogram);
            if (this.ECharts === null) {
                this.ECharts = echarts.init(document.getElementById('sale-graph-container'));
            }

            this.legendAdd(data);
            // 指定图表的配置项和数据
            let option = {
                title: {
                },
                tooltip: {
                    trigger: 'axis',  // 关键！显示同一X轴的所有Y值
                    axisPointer: {
                        type: 'line'  // 显示垂直参考线
                    }
                },
                toolbox: {
                    show: true,
                    feature: {
                        magicType: {
                            title: {
                                line: '折线图',
                                bar: '柱状图'
                            },
                            type: ['line', 'bar']
                        },
                    },
                    top: '0%',
                },
                grid: {
                    top: '10%',
                    left: '2%',
                    right: '2%',
                },
                legend: this.legend,
                dataZoom: [
                    {
                        id: 'dataZoomX',
                        type: 'slider',
                        xAxisIndex: [0],
                        filterMode: 'filter',
                        start: 0,
                        end: 100,
                    },
                ],
                xAxis: {
                    type: 'category',
                    data: data.map(item => item.planParams.modelPlanParamsSale.salePrice.toFixed(4)),
                },
                yAxis: [
                    {
                        type: 'value',
                        scale: true,
                        position: 'left',
                    }, {
                        type: 'value',
                        scale: true,
                        position: 'right',
                    }
                ],
                series: this.series(data),
            };

            this.ECharts.on('legendselectchanged', function (params) {
                that.legend.selected = params.selected;
            });
            // 使用刚指定的配置项和数据显示图表。
            this.ECharts.clear();
            this.ECharts.setOption(option);
        },
        Loading: function () {
            if (this.ECharts === null) {
                this.ECharts = echarts.init(document.getElementById('sale-graph-container'));
            }
            // 指定图表的配置项和数据
            let option = {
                graphic: {
                    id: 'loading-rect',
                    elements: [
                        {
                            type: 'group',
                            left: 'center',
                            top: 'center',
                            children: new Array(7).fill(0).map((val, i) => ({
                                type: 'rect',
                                x: i * 20,
                                shape: {
                                    x: 0,
                                    y: -40,
                                    width: 10,
                                    height: 80
                                },
                                style: {
                                    fill: '#5470c6'
                                },
                                keyframeAnimation: {
                                    duration: 1000,
                                    delay: i * 200,
                                    loop: true,
                                    keyframes: [
                                        {
                                            percent: 0.5,
                                            scaleY: 0.3,
                                            easing: 'cubicIn'
                                        },
                                        {
                                            percent: 1,
                                            scaleY: 1,
                                            easing: 'cubicOut'
                                        }
                                    ]
                                }
                            }))
                        }
                    ]
                }
            };
            // 使用刚指定的配置项和数据显示图表。
            this.ECharts.clear();
            this.ECharts.setOption(option);
        },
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
