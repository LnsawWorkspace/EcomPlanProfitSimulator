import { Model_PlanParams_Sale } from '../../../domain/plan/Model_PlanParams_Sale.js';
import { Model_PlanParams_Refund } from '../../../domain/plan/Model_PlanParams_Refund.js';
import { planWindowName } from '../../shared/window-name.js';
import { Model_PlanParams_Goods } from '../../../domain/plan/Model_PlanParams_Goods.js';
import { Model_PlanParams_Gift } from '../../../domain/plan/Model_PlanParams_Gift.js';

import { Model_PlanParams_Expense_PerOrder } from '../../../domain/plan/Model_PlanParams_Expense_PerOrder.js';
import { Model_PlanParams_Expense_MNPerOrder } from '../../../domain/plan/Model_PlanParams_Expense_MNPerOrder.js';
import { Model_PlanParams_Expense_Fixed } from '../../../domain/plan/Model_PlanParams_Expense_Fixed.js';

import { Model_PlanParams_Advertising } from '../../../domain/plan/Model_PlanParams_Advertising.js';

import { Entity_PlanParams } from '../../../domain/plan/Entity_PlanParams.js';
import { Repository_Workspace } from '../../../repository/Repository_Workspace.js';
import { Repository_PlanGroup } from '../../../repository/Repository_PlanGroup.js';
import { Repository_PlanMeta } from '../../../repository/Repository_PlanMeta.js';
import { Repository_PlanParams } from '../../../repository/Repository_PlanParams.js';
// 唯一格式化层 + 边界转换（toDecimal/isNil）：税务块的「值 → 字符串」都走它
import * as Format from '../../../infrastructure/utils/Format.js';
import Decimal from '../../../infrastructure/decimal.mjs';
import { SimulationCore } from "../../../service/SimulationCore.js";

import Percentage from '../../../infrastructure/Percentage.js';
import Money from '../../../infrastructure/Money.js';
import { subscribe as subscribeSync } from '../../shared/ecomplan-sync.js';
import { showRevenueAndCostWaterfallChart, showWaterfallDetail } from './report/charts.js';
import {
    getCostStructureData,
    getRefundCostStructureData,
    getrevenueAndCostWaterfallData,
    getWaterfallDetailData,
} from './report/charts-data.js';
import { calcVat, calcIncomeTax } from './report/tax.js';

class PlanReportPage {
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
    #waterfallDetailData = [];
    // 「调整方案」打开的参数页句柄：已开着时只 focus，不重新导航（避免丢掉未保存的编辑）
    #paramsWindow = null;
    // B4 跨标签同步：点过「稍后」只压住当次提示；收到下一次保存信号会重新提示（内存态，不写 localStorage）
    #syncNoticeDismissed = false;
    // 页面在后台时收到的信号先挂起，回到前台补弹一次
    #syncNoticePending = false;
    // B6 明细弹窗：打开前的触发元素 + Tab 循环的 keydown 处理器
    #waterfallTrigger = null;
    #modalKeydownHandler = null;

    /** 仓储工厂（默认实现；页面入口可注入替身） */
    #createRepositories = (workspaceId) => ({
        workspace: new Repository_Workspace(),
        planGroup: new Repository_PlanGroup(workspaceId),
        planMeta: new Repository_PlanMeta(workspaceId),
        planParams: new Repository_PlanParams(workspaceId),
    });

    /**
     * @param {Object} [deps] 依赖（由页面入口注入）
     * @param {Function} [deps.createRepositories] (workspaceId) => { workspace, planGroup, planMeta, planParams }
     * @param {SimulationCore} [deps.simulationCore]
     * @param {Object} [deps.elements] 元素表（PlanReportPage.resolveElements() 的结果）
     */
    constructor({ createRepositories, simulationCore, elements } = {}) {
        if (createRepositories) this.#createRepositories = createRepositories;
        this.#simulationCore = simulationCore ?? new SimulationCore();
        this.#elements = elements ?? PlanReportPage.resolveElements();
        this.#initializeShowToast();
    }

    async init() {
        this.#bindEvents();
        this.#bindSyncNotice();
        await this.#loadAndRender();
        Decimal.set({ precision: 40 });
    }
    /**
     * 初始化提示信息函数
     */
    #initializeShowToast() {
        this.#showToast = {
            success: (message, delay = 2000) => window.ui.toast(message, 'success', delay),
            warning: (message, delay = 2000) => window.ui.toast(message, 'warning', delay),
            error: (message, delay = 2000) => window.ui.toast(message, 'danger', delay),
            info: (message, delay = 2000) => window.ui.toast(message, 'info', delay),
        };
    }

    /**
     * 解析页面元素表（id 映射 + 选择器映射），供构造函数注入
     * @param {Document} [root=document]
     * @returns {Object}
     */
    static resolveElements(root = document) {
        const elements_id = {
            viewRoiGraphButton: 'viewRoiGraphButton',
            viewSaleGraphButton: 'viewSaleGraphButton',
            viewVolumeGraphButton: 'viewVolumeGraphButton',
            viewSaleVolumeGraphButton: 'viewSaleVolumeGraphButton',
            viewRoiSaleGraphButton: 'viewRoiSaleGraphButton',
            viewRoiVolumeGraphButton: 'viewRoiVolumeGraphButton',

            reportAnalysisMenuBtn: 'report-analysis-menu-btn',
            reportAnalysisMenu: 'report-analysis-menu',
            adjustPlanBtn: 'adjust-plan-btn',
            footerAdjustPlanBtn: 'footer-adjust-plan-btn',
            footerAnalysisBtn: 'footer-analysis-btn',
            waterfallDetailBtn: 'waterfall-detail-btn',
            waterfallChart: 'revenueAndCostWaterfallChart',
            waterfallDetailModal: 'waterfall-detail-modal',
            waterfallDetailClose: 'waterfall-detail-close',
            waterfallDetailBackdrop: 'waterfall-detail-backdrop',
            treemapTabs: 'treemap-tabs',
        };
        const element_class = {
            treemapTabButtons: '#treemap-tabs [data-treemap-tab]',
        };
        const elements = {};
        for (const [key, id] of Object.entries(elements_id)) {
            elements[key] = root.getElementById(id);
        }
        for (const [key, selector] of Object.entries(element_class)) {
            elements[key] = root.querySelectorAll(selector);
        }
        return elements;
    }
    /**
     * 设置事件监听
     */
    #bindEvents() {
        // 使用Map和forEach优化事件监听设置
        const clickListeners = new Map([
            // 调整方案：直接跳到这个方案的参数页；参数页已开着时切到那个标签（不新开重复标签）
            ['adjustPlanBtn', () => this.#openPlanParams()],
            ['viewRoiGraphButton', () => {
                if (this.#reportData.modelReportAdvertising?.广告名称) {
                    window.open(`planReportRoiGraph.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`, planWindowName('graph-roi', this.#planMeta.id));
                } else {
                    this.#showToast.info('该方案未设置广告投放，无法查看ROI图表');
                }
            }],
            ['viewSaleGraphButton', () => {
                window.open(`planReportSaleGraph.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`, planWindowName('graph-sale', this.#planMeta.id));
            }],
            ['viewVolumeGraphButton', () => {
                window.open(`planReportVolumeGraph.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`, planWindowName('graph-volume', this.#planMeta.id));
            }],
            ['viewSaleVolumeGraphButton', () => {
                window.open(`planReportSaleVolumeGraph.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`, planWindowName('graph-saleVolume', this.#planMeta.id));
            }],
            ['viewRoiSaleGraphButton', () => {
                if (this.#reportData.modelReportAdvertising?.广告名称) {
                    window.open(`planReportRoiSaleGraph.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`, planWindowName('graph-roiSale', this.#planMeta.id));
                } else {
                    this.#showToast.info('该方案未设置广告投放，无法查看ROI-销量图表');
                }
            }],
            ['viewRoiVolumeGraphButton', () => {
                if (this.#reportData.modelReportAdvertising?.广告名称) {
                    window.open(`planReportRoiVolumeGraph.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`, planWindowName('graph-roiVolume', this.#planMeta.id));
                } else {
                    this.#showToast.info('该方案未设置广告投放，无法查看ROI-销量图表');
                }
            }],

            ['reportAnalysisMenuBtn', () => {
                this.#toggleAnalysisMenu();
            }],
            ['footerAdjustPlanBtn', () => this.#openPlanParams()],
            ['footerAnalysisBtn', () => {
                this.#elements.reportAnalysisMenuBtn?.scrollIntoView({ block: 'center' });
                this.#openAnalysisMenu(true);
            }],
            ['waterfallDetailBtn', () => this.#openWaterfallDetail()],
            ['waterfallChart', () => this.#openWaterfallDetail()],
            ['waterfallDetailClose', () => this.#closeWaterfallDetail()],
            ['waterfallDetailBackdrop', () => this.#closeWaterfallDetail()],
        ]);

        for (const [elementKey, handler] of clickListeners) {
            this.#elements[elementKey]?.addEventListener('click', handler);
        }

        // 成本结构 / 退款损失切换（tab 语义：role=tablist/tab + aria-selected）
        this.#elements.treemapTabButtons?.forEach((button) => {
            button.addEventListener('click', () => this.#switchTreemapTab(button.dataset.treemapTab));
            button.addEventListener('keydown', (event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                const buttons = [...this.#elements.treemapTabButtons];
                const index = buttons.indexOf(button);
                const step = event.key === 'ArrowRight' ? 1 : -1;
                const next = buttons[(index + step + buttons.length) % buttons.length];
                next?.focus();
                this.#switchTreemapTab(next?.dataset.treemapTab || 'cost');
            });
        });

        // 分析图菜单：点击外部关闭；Esc 关闭并把焦点还给触发按钮
        document.addEventListener('click', (event) => {
            // 页尾「看分析图」按钮本身也会打开菜单，别被这条外部点击立即关掉
            if (!event.target.closest?.('.rp-menu-wrap, #footer-analysis-btn')) {
                this.#closeAnalysisMenu(false);
            }
        });
        // 菜单键盘语义：↑↓ 切换项，Home/End 首尾，Esc 关闭并归焦点
        this.#elements.reportAnalysisMenu?.addEventListener('keydown', (event) => {
            const items = [...this.#elements.reportAnalysisMenu.querySelectorAll('[role="menuitem"]')];
            if (!items.length) return;
            const current = items.indexOf(document.activeElement);
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                const next = items[(current + step + items.length) % items.length];
                next?.focus();
            } else if (event.key === 'Home' || event.key === 'End') {
                event.preventDefault();
                (event.key === 'Home' ? items[0] : items[items.length - 1])?.focus();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                this.#closeAnalysisMenu(true);
            }
        });
        this.#elements.reportAnalysisMenuBtn?.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                this.#openAnalysisMenu(true);
            }
        });
        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            if (!this.#elements.reportAnalysisMenu?.classList.contains('u-hidden')) {
                this.#closeAnalysisMenu(true);
            }
            this.#closeWaterfallDetail();
        });
        window.addEventListener('resize', () => this.#positionAnalysisMenu());
    }
    /**
     * 初始化方案报告
     */
    async #loadAndRender() {
        //从url获取planId参数
        const urlParams = new URLSearchParams(window.location.search);
        const planId = urlParams.get('planId');
        const workspaceId = urlParams.get('workspaceId');
        const groupId = urlParams.get('groupId');
        if (workspaceId === undefined || workspaceId === null || workspaceId === ''
            || groupId === undefined || groupId === null || groupId === ''
            || planId === undefined || planId === null || planId === ''
        ) { this.#showFatalState('missing-url-params'); return; }
        const repositories = this.#createRepositories(workspaceId);
        this.#repositoryWorkspace = repositories.workspace;
        await this.#repositoryWorkspace.initDatabase();
        this.#workspace = await this.#repositoryWorkspace.getWorkspaceById(workspaceId);
        // 可以关闭 repositoryWorkspace了，因为不需要了
        this.#repositoryWorkspace.close();
        if (this.#workspace) {
            // 注意 repositoryPlanGroup, repositoryPlanMeta 和 repositoryPlanParams 用的是同一个链接，都是 workspaceId 对应的链接。 workspaceId 是库的名称。
            this.#repositoryPlanGroup = repositories.planGroup;
            await this.#repositoryPlanGroup.initDatabase();
            this.#repositoryPlanMeta = repositories.planMeta;
            await this.#repositoryPlanMeta.initDatabase();
            this.#repositoryPlanParams = repositories.planParams;
            await this.#repositoryPlanParams.initDatabase();
            this.#planGroup = await this.#repositoryPlanGroup.getPlanGroupById(groupId);
            if (this.#planGroup) {
                this.#planMeta = await this.#repositoryPlanMeta.getPlanMetaById(planId);
                if (this.#planMeta) {
                    this.#planParams = await this.#repositoryPlanParams.getPlanParamsById(this.#planMeta.id);
                    if (this.#planParams) {
                        // 修改 .main-title 下的H1的内容
                        if (this.#planMeta && this.#planMeta.name) {
                            const titleElement = document.querySelector('.main-title');
                            if (titleElement) {
                                titleElement.textContent = `${this.#workspace.name} / ${this.#planGroup.name} / ${this.#planMeta.name}`;
                            }
                            const planTitleElement = document.getElementById('report-plan-title');
                            if (planTitleElement) planTitleElement.textContent = this.#planMeta.name;
                            document.title = `${this.#planMeta.name} - 方案报告`;
                            const workspaceElement = document.getElementById('current-workspace-name');
                            if (workspaceElement) workspaceElement.textContent = this.#workspace.name;
                        }
                        if (!this.#hasCompleteParams(this.#planParams)) {
                            this.#showFatalState('incomplete-plan-params');
                            return;
                        }
                        this.#reportData = this.#simulationCore.runSimulation(this.#planParams);
                        const __reportDTO = this.#reportData.toSerializable();
                        console.log("可读性报表：", __reportDTO);
                        console.log("JSON报表：", JSON.stringify(__reportDTO));
                        if (new URLSearchParams(window.location.search).get('format') === 'json') {
                            // ?format=json：只输出结构化 JSON，便于外部工具读取
                            const __jsonText = JSON.stringify(__reportDTO, null, 2).replace(/</g, '\u003c');
                            document.body.innerHTML = '<pre id="ecomplan-json" style="padding:16px;white-space:pre-wrap;">' + __jsonText + '</pre>';
                            window.ecomplanDebug?.publish({ data: __reportDTO });
                            return;
                        }
                        this.#showReport();
                        window.ecomplanDebug?.publish({ data: __reportDTO });
                    } else {
                        this.#showFatalState('missing-plan-params');
                    }
                } else {
                    this.#showFatalState('plan-not-found');
                }
            } else {
                this.#showFatalState('plan-not-found');
            }
        } else {
            this.#showFatalState('plan-not-found');
        }
    }
    /**
     * 错误态：保留顶栏，只把主内容区换成「结论 + 说明 + 两个出口」，
     * 不再用 body.innerHTML 覆盖整页（避免顶栏/后退一起消失）。
     * code 同时写进 window.__ecomplan.error（技能脚本读），ready 语义不变（仍为 false）。
     */
    /**
     * 订阅「参数页保存」信号。只认当前方案；绝不自动刷新。
     * 页面在后台时先挂起，等 visibilitychange 回到前台再弹一次。
     */
    #bindSyncNotice() {
        try {
            subscribeSync((message) => {
                if (!message || !message.planId) return;
                const currentPlanId = this.#planMeta?.id;
                if (!currentPlanId || message.planId !== currentPlanId) return;
                // 新信号 = 重新提示：「稍后」只压住当次，不锁死整个会话
                this.#syncNoticeDismissed = false;
                if (document.hidden) {
                    this.#syncNoticePending = true;
                    return;
                }
                this.#renderSyncNotice();
            });
            document.addEventListener('visibilitychange', () => {
                if (document.hidden || !this.#syncNoticePending) return;
                this.#syncNoticePending = false;
                if (this.#syncNoticeDismissed) return;
                this.#renderSyncNotice();
            });
        } catch (error) {
            // 同步不可用时静默降级，不影响报告页
        }
    }
    /**
     * 渲染「参数已更新」提示条（复用 .rp-notice--info 与 #rpPlanNotice 容器）
     * 只提示 + 两个动作，不自动刷新
     */
    #renderSyncNotice() {
        const box = document.getElementById('rpPlanNotice');
        if (!box) return;
        box.innerHTML = '';
        const notice = document.createElement('div');
        notice.className = 'rp-notice rp-notice--info';
        notice.id = 'rpPlanNoticeBar';

        const text = document.createElement('div');
        text.textContent = '参数已更新，当前显示的是旧结果';

        const actions = document.createElement('div');
        actions.className = 'rp-actions';
        const refreshBtn = document.createElement('button');
        refreshBtn.type = 'button';
        refreshBtn.className = 'rp-text-btn';
        refreshBtn.id = 'rpPlanNoticeRefresh';
        refreshBtn.textContent = '刷新';
        refreshBtn.addEventListener('click', () => location.reload());

        const laterBtn = document.createElement('button');
        laterBtn.type = 'button';
        laterBtn.className = 'rp-text-btn';
        laterBtn.id = 'rpPlanNoticeLater';
        laterBtn.textContent = '稍后';
        laterBtn.addEventListener('click', () => {
            this.#syncNoticeDismissed = true;
            this.#syncNoticePending = false;
            box.innerHTML = '';
            box.hidden = true;
        });

        actions.appendChild(refreshBtn);
        actions.appendChild(laterBtn);
        notice.appendChild(text);
        notice.appendChild(actions);
        box.appendChild(notice);
        box.hidden = false;
    }
    /**
     * 必填三项是否齐备：售价 > 0、单量 > 0、商品至少一条。
     * 缺任一项时算出来的"报告"没有意义，直接进不完整态，不给看数字。
     */
    #hasCompleteParams(planParams) {
        const sale = planParams?.modelPlanParamsSale;
        const price = Number(sale?.salePrice?.toNumber?.() ?? NaN);
        const qty = Number(sale?.payOrderQuantity?.toNumber?.() ?? NaN);
        if (!Number.isFinite(price) || price <= 0) return false;
        if (!Number.isFinite(qty) || qty <= 0) return false;
        const goods = planParams?.modelPlanParamsGoods || [];
        return Array.isArray(goods) && goods.length > 0;
    }

    #showFatalState(code) {
        // 错误态不再展示「正在计算…」
        document.getElementById('report-loading')?.remove();
        const COPY = {
            'missing-url-params': {
                title: '链接缺少必要参数',
                desc: '报告链接需要 workspaceId、groupId、planId 三个参数，当前链接不完整，通常是复制时被截断。请回工作台重新打开这份报告。',
                paramsAction: false,
            },
            'plan-not-found': {
                title: '方案不存在或已被删除',
                desc: '它可能已被删除，或所在的数据空间 / 方案组被移除。可以回工作台确认，或去参数页重新保存一次参数。',
                paramsAction: true,
            },
            'missing-plan-params': {
                title: '方案参数还没填',
                desc: '这个方案还没有保存过参数，所以暂时算不出报告。先补齐售价、目标单量和商品成本，再回来看报告。',
                paramsAction: true,
            },
            'incomplete-plan-params': {
                title: '方案参数不完整',
                desc: '售价、目标单量和至少一条商品信息都必须填写，才会生成报告。去参数页补齐后回来即可。',
                paramsAction: true,
            },
        };
        const copy = COPY[code] || COPY['plan-not-found'];
        const fatal = document.getElementById('report-fatal');
        if (fatal) {
            // 只隐藏主内容区里的正常模块（用内联 display，避免被各模块自己的 display 规则顶掉），顶栏不动
            document.querySelectorAll('.rp-page-inner > *').forEach((el) => {
                if (el !== fatal) el.style.display = 'none';
            });
            const titleEl = document.getElementById('report-fatal-title');
            const descEl = document.getElementById('report-fatal-desc');
            if (titleEl) titleEl.textContent = copy.title;
            if (descEl) descEl.textContent = copy.desc;
            const paramsLink = document.getElementById('report-fatal-params');
            if (paramsLink) {
                const search = new URLSearchParams(window.location.search);
                const query = new URLSearchParams();
                ['workspaceId', 'groupId', 'planId'].forEach((key) => {
                    const value = search.get(key);
                    if (value) query.set(key, value);
                });
                const complete = ['workspaceId', 'groupId', 'planId'].every((key) => query.get(key));
                if (copy.paramsAction && complete) {
                    // .rp-btn 自带 display:inline-flex，hidden 属性会被作者样式顶掉，这里用内联 display 控制显隐
                    paramsLink.style.display = '';
                    paramsLink.setAttribute('href', `/page/planParams/planParams.html?${query.toString()}`);
                } else {
                    // URL 参数不全时无法拼出有意义的参数页链接，隐藏这个出口，只留「返回工作台」
                    paramsLink.style.display = 'none';
                }
            }
            fatal.hidden = false;
        }
        if (this.#workspace?.name) {
            const wsName = document.getElementById('current-workspace-name');
            if (wsName) wsName.textContent = this.#workspace.name;
        }
        document.title = `${copy.title} - 方案报告`;
        window.ecomplanDebug?.fail(code);
        console.warn('[planReport] 无法渲染报告：' + code);
    }

    #showReport() {
        if (!this.#reportData) {
            this.#showToast.error('没有可显示的报告数据');
            return;
        }
        this.#showReport_Main();
        this.#showCharts();
        this.#showGoodsTable();
        this.#showGiftTable();
        this.#showEnpenseTable();
        // 缺项黄条 + 「--」的悬停解释 + 移除加载文字（数字节点文本一律不动）
        this.#renderMissingNotice();
        this.#annotateUnavailableMetrics();
        this.#removeLoadingState();
    }
    /**
     * 移除「正在计算…」文字状态（HTML 里静态放置，首帧可见）
     */
    #removeLoadingState() {
        document.getElementById('report-loading')?.remove();
    }
    /**
     * 缺项黄条。多个缺项合并成一条；不缺项不渲染；只插一次（重复调用会替换）
     */
    #renderMissingNotice() {
        const mains = document.querySelector('.rp-mains');
        if (!mains) return;
        mains.querySelector('.rp-notice--warn')?.remove();
        const params = this.#planParams;
        const sale = params?.modelPlanParamsSale;
        // 商品可能是数组，也可能是单对象（Entity_PlanParams.parse 两种都支持）
        const goodsRaw = params?.modelPlanParamsGoods;
        const goodsCount = Array.isArray(goodsRaw) ? goodsRaw.length : (goodsRaw ? 1 : 0);
        const price = Number(sale?.salePrice?.toNumber?.() ?? 0);
        const quantity = Number(sale?.payOrderQuantity?.toNumber?.() ?? 0);
        const missing = [];
        // 不填推广是正常情景（自然流量），不作为"缺参数"提示
        if (!price) missing.push('未填写售价（收入相关指标暂不可用）');
        if (!quantity) missing.push('未填写目标单量（单量相关指标暂不可用）');
        if (!goodsCount) missing.push('未填写商品成本（总成本偏低）');
        if (!missing.length) return;
        const notice = document.createElement('div');
        notice.className = 'rp-notice rp-notice--warn';
        const icon = document.createElement('i');
        icon.className = 'bi bi-exclamation-triangle';
        icon.setAttribute('aria-hidden', 'true');
        const body = document.createElement('div');
        body.textContent = `本方案${missing.join('、')}。`;
        const link = document.createElement('a');
        link.setAttribute('href', this.#paramsPageUrl());
        link.textContent = '去参数页补充 →';
        body.appendChild(link);
        notice.appendChild(icon);
        notice.appendChild(body);
        mains.insertBefore(notice, mains.firstElementChild);
    }
    /**
     * 给值为「--」的指标节点补 title（悬停解释原因），不改文本、不加可见文字
     */
    #annotateUnavailableMetrics() {
        const AD_INAPPLICABLE = new Set(['totalROI_Advertising', 'ext_roi', 'ext_jroi', 'ext_roi_15', 'ext_roi_30']);
        const nodes = document.querySelectorAll([
            '.rp-mains [id]', '.rp-mains [data-metric]',
            '.rp-row2 [id]', '.rp-row2 [data-metric]',
            '.rp-row3 [id]', '.rp-row3 [data-metric]',
        ].join(','));
        nodes.forEach((el) => {
            // 只处理叶子节点（文本即指标值），避免给卡片/容器加 title
            if (el.children.length) return;
            const text = (el.textContent || '').trim();
            if (text === '--' || text === '—') {
                el.title = AD_INAPPLICABLE.has(el.id)
                    ? '本方案未填写推广信息，不适用'
                    : '本方案该项不适用或未配置';
                el.dataset.b3Title = '1';
            } else if (el.dataset.b3Title) {
                el.removeAttribute('title');
                delete el.dataset.b3Title;
            }
        });
    }
    #showReport_Main() {
        const d = this.#reportData;
        const fmtMoney = (value, digits = 2) => Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
        const fmtPct = (percentage) => percentage ? percentage.toPercentString(2) : "--";
        const set = (id, value) => {
            const element = document.getElementById(id);
            if (element) element.textContent = value;
        };
        const setMetric = (name, value) => {
            document.querySelectorAll(`[data-metric="${name}"]`).forEach((element) => { element.textContent = value; });
        };
        const signedClass = (element, value) => {
            if (!element) return;
            element.classList.toggle("negative", value < 0);
            element.classList.toggle("positive", value > 0);
        };

        const sales = d.modelReportSalesRevenue;
        const ext = d.modelReportExt;
        const grossOrders = sales.订单数量_退款前.toNumber();
        const effectiveOrders = sales.订单数量_退款后.toNumber();
        const gmv = sales.GMV_退款前.toNumber();
        const saleAmount = sales.销售金额_退款后.toNumber();
        const revenue = sales.收入_退款后.toNumber();
        // 销项税 = 销售额(含税) − 收入(不含税)，与 report/tax.js 的 output 同一口径
        const outputTax = Format.toDecimal(sales.销售金额_退款后).minus(Format.toDecimal(sales.收入_退款后));
        const refundRate = grossOrders ? (1 - effectiveOrders / grossOrders) * 100 : 0;
        const taxRate = revenue ? (saleAmount / revenue - 1) * 100 : 0;

        set("totalOrderCount", grossOrders.toLocaleString("zh-CN"));
        set("totalValidOrderCount", effectiveOrders.toLocaleString("zh-CN"));
        set("totalGMV", fmtMoney(gmv));
        set("totalSaleAmount", fmtMoney(saleAmount));
        set("totalRevenue", fmtMoney(revenue));
        set("funnelRefundRate", refundRate.toFixed(2) + "%");
        set("funnelTaxRate", taxRate.toFixed(2) + "%");
        setMetric("saleAmount", fmtMoney(saleAmount));
        setMetric("revenue", fmtMoney(revenue));
        setMetric("outputTax", Format.fmtMoney(outputTax, { digits: 2 }));

        const totalCost = ext.总成本.toNumber();
        set("totalCost", fmtMoney(totalCost));
        setMetric("totalCost", fmtMoney(totalCost));

        const goodsCost = d.modelReportGoodsCost.商品成本_有效成本.toNumber();
        const adCost = d.modelReportAdvertising.广告费用_有效成本.toNumber();
        setMetric("goodsCost", fmtMoney(goodsCost));
        setMetric("adCost", fmtMoney(adCost));

        const profit = ext.利润.toNumber();
        const profitText = (profit < 0 ? "-¥" : "¥") + fmtMoney(Math.abs(profit));
        set("totalProfit", profitText);
        setMetric("profit", profitText);
        const profitElement = document.getElementById("totalProfit");
        signedClass(profitElement, profit);
        const badge = document.getElementById("profit-state");
        if (badge) {
            badge.textContent = profit < 0 ? "亏损" : "盈利";
            badge.classList.toggle("is-loss", profit < 0);
            badge.classList.toggle("is-profit", profit >= 0);
        }
        const profitCard = document.getElementById("profit-card");
        if (profitCard) {
            profitCard.classList.toggle("is-loss", profit < 0);
            profitCard.classList.toggle("is-gain", profit >= 0);
        }

        const profitRate = ext.利润率;
        const costProfitRate = ext.资本回报率;
        const adReturnRate = ext.推广回报率;
        const hasAd = Boolean(d.planParams.modelPlanParamsAdvertising?.name) && adCost > 0;
        const effectiveRate = grossOrders ? effectiveOrders / grossOrders * 100 : 0;
        set("totalProfit_Per", fmtPct(profitRate));
        set("totalROI_Business", fmtPct(costProfitRate));
        set("totalROI_Advertising", hasAd ? fmtPct(adReturnRate) : "--");
        set("effectiveOrderRate", effectiveRate.toFixed(2) + "%");
        set("keyRefundRate", refundRate.toFixed(2) + "%");
        setMetric("profitRate", fmtPct(profitRate));
        setMetric("costProfitRate", fmtPct(costProfitRate));
        signedClass(document.getElementById("totalProfit_Per"), profitRate?.value?.toNumber?.() || 0);
        signedClass(document.getElementById("totalROI_Business"), costProfitRate?.value?.toNumber?.() || 0);
        signedClass(document.getElementById("totalROI_Advertising"), adReturnRate?.value?.toNumber?.() || 0);

        const profitRateValue = Number(profitRate?.value?.toNumber?.() || 0) * 100;
        const gauge = document.getElementById("profitRateGauge");
        if (gauge) {
            const fill = Math.max(0, Math.min(100, Math.abs(profitRateValue)));
            // 数据色：正 = profit-pos（绿），负 = profit-neg（红）；轨道用中性 --rp-soft
            const color = profitRateValue < 0 ? "var(--rp-data-profit-neg)" : "var(--rp-data-profit-pos)";
            gauge.style.background = `conic-gradient(${color} 0 ${fill}%, var(--rp-soft) ${fill}% 100%)`;
        }
        const costProfitRateValue = Number(costProfitRate?.value?.toNumber?.() || 0) * 100;
        const costGauge = document.getElementById("costProfitRateGauge");
        if (costGauge) {
            const fill = Math.max(0, Math.min(100, Math.abs(costProfitRateValue)));
            const color = costProfitRateValue < 0 ? "var(--rp-data-profit-neg)" : "var(--rp-data-profit-pos)";
            costGauge.style.background = `conic-gradient(${color} 0 ${fill}%, var(--rp-soft) ${fill}% 100%)`;
        }

        // 效率条按指标语义上色：有效单量率 = 正向（profit-pos），退款率 = 逆向（refund 红系）
        const meterData = [
            ["effectiveOrderRate", effectiveRate / 100, "positive"],
            ["refundRate", refundRate / 100, "refund"],
        ];
        const maxAbs = Math.max(0.0001, ...meterData.map(([, value]) => Math.abs(value)));
        meterData.forEach(([name, value, tone]) => {
            const meter = document.querySelector(`[data-meter="${name}"]`);
            if (!meter) return;
            meter.style.width = Math.min(48, Math.max(2, Math.abs(value) / maxAbs * 46)) + "%";
            meter.classList.remove("positive", "negative", "refund");
            meter.classList.add(tone);
            // 退款率用 --rp-data-refund-mid；class="refund" 供 CSS 侧覆盖，这里用 token 兜底
            if (tone === "refund") meter.style.background = "var(--rp-data-refund-mid)";
            else meter.style.removeProperty("background");
        });

        set("totalAdvertisingMoney", fmtMoney(adCost));
        set("ext_roi", hasAd ? (d.planParams.modelPlanParamsAdvertising?.roi?.toString() || "--") : "--");
        set("ext_jroi", hasAd ? (ext.净ROI.toLocaleFixed(2) || "--") : "--");

        set("totalRefundCost", fmtMoney(ext.因退款造成的成本损失.toNumber()));
        set("totalRefundProfit", fmtMoney(ext.因退款造成的利润损失.toNumber()));
        set("refundRateText", refundRate.toFixed(2) + "%");
        set("refundEffOrders", effectiveOrders.toLocaleString("zh-CN"));
        set("refundGrossOrders", grossOrders.toLocaleString("zh-CN"));

        // 税务块（计算在 report/tax.js 的纯函数里，这里只负责写回与格式化）
        const vat = calcVat(d, this.#planParams.modelPlanParamsAdvertising?.inputRate);
        set("vatOutput", Format.fmtMoney(vat.output, { digits: 2 }));
        set("vatInput", Format.fmtMoney(vat.input, { digits: 2 }));
        set("vatDeemed", Format.fmtMoney(vat.deemed, { digits: 2 }));
        set("vatPayable", Format.fmtMoney(vat.payable, { digits: 2 }));

        const incomeTax = calcIncomeTax(d);
        set("ext_roi_15", Format.fmtMoney(incomeTax.adjustment15, { digits: 2 }));
        set("ext_roi_30", Format.fmtMoney(incomeTax.adjustment30, { digits: 2 }));
        set("taxable_15", Format.fmtMoney(incomeTax.taxable15, { digits: 2 }));
        set("taxable_30", Format.fmtMoney(incomeTax.taxable30, { digits: 2 }));
        set("tax_15", Format.fmtMoney(incomeTax.tax15, { digits: 2 }));
        set("tax_30", Format.fmtMoney(incomeTax.tax30, { digits: 2 }));
    }

    #showCharts() {
        const costData = getCostStructureData(this.#reportData);
        const refundData = getRefundCostStructureData(this.#reportData);
        this.#waterfallDetailData = getWaterfallDetailData(this.#reportData);
        showRevenueAndCostWaterfallChart(getrevenueAndCostWaterfallData(this.#reportData));
        this.#renderCostList("cost", costData);
        this.#renderCostList("refund", refundData);
    }

    #renderCostList(type, data) {
        const container = document.getElementById(type === "refund" ? "refundCostStructureList" : "costStructureList");
        if (!container) return;
        const children = (data?.children || []).filter((item) => Number(item.value || 0) > 0).sort((a, b) => b.value - a.value);
        const total = children.reduce((sum, item) => sum + Number(item.value || 0), 0);
        const max = Math.max(0.0001, ...children.map((item) => Number(item.value || 0)));
        const money = (value) => "¥" + Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        if (!children.length) {
            container.innerHTML = '<div class="rp-cost-empty">暂无数据</div>';
            return;
        }
        container.innerHTML = children.map((item, index) => {
            const value = Number(item.value || 0);
            return `<div class="rp-cost-row">
                <div class="rp-cost-top"><span class="name">${item.name}</span><span class="val">${money(value)} · ${(value / total * 100).toFixed(1)}%</span></div>
                <div class="rp-cost-track"><i class="${index === 0 ? "" : "gray"}" style="width:${Math.max(1, value / max * 100)}%"></i></div>
            </div>`;
        }).join("") + `<div class="rp-cost-foot"><span>合计 ${money(total)}</span><span>${children.length} 项</span></div>`;
    }
    // 明细表公共格式化（5 列，方案 A）
    // 金额统一 2 位小数；舍入沿用 Money 的默认舍入模式（HALF_EVEN，见 Money.ROUND_DEFAULT）
    #tableMoney(value) {
        if (!value || typeof value.toLocaleFixed !== "function") return "—";
        return value.toLocaleFixed(2);
    }
    // 占比 = 分段损失 / 有效成本；分母为 0 或数据缺失时返回 0，避免 NaN 泄漏到页面
    #tableRatio(part, base) {
        if (!part || !base || typeof part.dividedBy !== "function") return 0;
        if (!base.toNumber()) return 0;
        return Number(part.dividedBy(base).toNumber());
    }
    #tablePercent(part, base) {
        return new Percentage(this.#tableRatio(part, base)).toPercentString(2);
    }
    // 第 4 列：主值（退款损失合计）+ 副行（售前 · 售中 · 售后 三段金额）
    // note 有值时（固定支出）主值显示 —，副行显示说明文字
    #tableRefundCell(total, bef, ing, aft, note) {
        if (note) {
            return `<td class="text-end rp-cell-money"><div class="rp-cell-main">—</div><div class="rp-cell-sub">${note}</div></td>`;
        }
        const sub = [bef, ing, aft].map((part) => this.#tableMoney(part)).join(" · ");
        return `<td class="text-end rp-cell-money"><div class="rp-cell-main">${this.#tableMoney(total)}</div><div class="rp-cell-sub">${sub}</div></td>`;
    }
    // 赠品「有效成本」：额外缴税（视同销售销项税）> 0 时补一行副行，信息保留但不占独立列
    #giftEffectiveCell(effective, extraTax) {
        const main = this.#tableMoney(effective);
        const tax = extraTax && typeof extraTax.toNumber === "function" ? extraTax.toNumber() : 0;
        if (!(tax > 0)) return `<td class="text-end">${main}</td>`;
        return `<td class="text-end rp-cell-money"><div class="rp-cell-main">${main}</div><div class="rp-cell-sub">含额外缴税 ¥${this.#tableMoney(extraTax)}</div></td>`;
    }
    // 三段占比文字：售前 · 售中 · 售后（各占该行有效成本的比例）
    #tableSegText(bef, ing, aft, base) {
        return [bef, ing, aft].map((part) => this.#tablePercent(part, base)).join(" · ");
    }
    // 第 5 列：两行结构，与「退款损失」列同构
    //   第 1 行：整行退款损失占比（三段之和 ÷ 该行有效成本）
    //   第 2 行：三段堆叠条（按三段金额比例）+ 三段各自占比小字
    #tableSplitCell(bef, ing, aft, base, note) {
        if (note) return `<td class="rp-cell-split-cell"><div class="rp-cell-main">—</div></td>`;
        const parts = [bef, ing, aft].map((part) => (part && typeof part.toNumber === "function" ? Math.max(0, part.toNumber()) : 0));
        const segmentTotal = parts.reduce((sum, value) => sum + value, 0);
        const baseNum = base && typeof base.toNumber === "function" ? base.toNumber() : 0;
        const totalPercent = baseNum
            ? new Percentage(segmentTotal / baseNum).toPercentString(2)
            : new Percentage(0).toPercentString(2);
        const segText = this.#tableSegText(bef, ing, aft, base);
        if (!segmentTotal) {
            return `<td class="rp-cell-split-cell"><div class="rp-cell-main">${totalPercent}</div><div class="rp-cell-sub rp-cell-split">${segText}</div></td>`;
        }
        const segments = parts
            .map((value) => `<i class="rp-split-seg" style="width:${(value / segmentTotal * 100).toFixed(2)}%"></i>`)
            .join("");
        return `<td class="rp-cell-split-cell"><div class="rp-cell-main">${totalPercent}</div><div class="rp-cell-sub rp-cell-split"><span class="rp-split-bar">${segments}</span>${segText}</div></td>`;
    }
    // <table data-rows="N"> 由渲染层写入（N = 数据行数，不含合计行），供 CSS 判断少行不带线
    #syncTableRows(tbody, count) {
        const table = tbody?.closest("table");
        if (table) table.dataset.rows = String(count);
        return table;
    }
    // 参数页地址：空态里的「去参数页添加」链接，带当前三参数
    #paramsPageUrl() {
        const query = new URLSearchParams({
            workspaceId: this.#workspace?.id || "",
            groupId: this.#planGroup?.id || "",
            planId: this.#planMeta?.id || "",
        }).toString();
        return `/page/planParams/planParams.html?${query}`;
    }
    #showGoodsTable() {
        const tbody = document.getElementById('Report_Container_Goods');
        const foot = document.getElementById('Report_Container_Goods_Foot');
        if (!tbody || !foot) return;
        const table = tbody.closest('table');
        const cardBody = table?.parentElement;
        const data = this.#reportData.modelReportGoodsCost;
        const details = data.明细 || [];
        // 0 行统一空态（与赠品表同一套）
        if (details.length === 0) {
            if (table) table.dataset.rows = '0';
            if (cardBody) cardBody.innerHTML = this.#tableEmptyHtml('本方案没有商品', '商品成本是总成本的主要部分，先去参数页添加商品。');
            return;
        }
        tbody.innerHTML = '';
        details.forEach(item => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                        <td class="product-col">${item.商品名称}</td>
                        <td class="text-end">${this.#tableMoney(item.商品成本_有效成本)}</td>
                        <td class="text-end">${this.#tableMoney(item.商品成本_退款后)}</td>
                        ${this.#tableRefundCell(item.商品成本_总退款损失, item.商品成本_售前损失, item.商品成本_售中损失, item.商品成本_售后损失)}
                        ${this.#tableSplitCell(item.商品成本_售前损失, item.商品成本_售中损失, item.商品成本_售后损失, item.商品成本_有效成本)}
                        `;
            tbody.appendChild(tr);
        });
        this.#syncTableRows(tbody, details.length);
        foot.innerHTML = '';
        // 只有 1 行时，合计与唯一数据行完全重复，不渲染 tfoot
        if (details.length <= 1) return;
        const tr = document.createElement('tr');
        tr.innerHTML = `
                    <td class="fw-bold product-col">总计</td>
                    <td class="text-end">${this.#tableMoney(data.商品成本_有效成本)}</td>
                    <td class="text-end">${this.#tableMoney(data.商品成本_退款后)}</td>
                    ${this.#tableRefundCell(data.商品成本_总退款损失, data.商品成本_售前损失, data.商品成本_售中损失, data.商品成本_售后损失)}
                    ${this.#tableSplitCell(data.商品成本_售前损失, data.商品成本_售中损失, data.商品成本_售后损失, data.商品成本_有效成本)}
                    `;
        foot.appendChild(tr);
    }
    #showGiftTable() {
        const tbody = document.getElementById('Report_Container_Gift');
        const foot = document.getElementById('Report_Container_Gift_Foot');
        if (!tbody || !foot) return;
        const table = tbody.closest('table');
        const cardBody = table?.parentElement;
        const data = this.#reportData.modelReportGiftCost;
        const details = data.明细 || [];
        // 0 行：不渲染 <table> 与表头，改渲染空态块（用户从空态里的链接去参数页添加）
        if (details.length === 0) {
            if (table) table.dataset.rows = '0';
            if (cardBody) cardBody.innerHTML = this.#tableEmptyHtml('本方案没有赠品', '没有赠品时赠品成本为 0，这一块不用填。');
            return;
        }
        tbody.innerHTML = '';
        details.forEach(item => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                        <td class="product-col">${item.赠品名称}</td>
                        ${this.#giftEffectiveCell(item.赠品成本_有效成本, item.赠品成本_额外缴税)}
                        <td class="text-end">${this.#tableMoney(item.赠品成本_退款后)}</td>
                        ${this.#tableRefundCell(item.赠品成本_总退款损失, item.赠品成本_售前损失, item.赠品成本_售中损失, item.赠品成本_售后损失)}
                        ${this.#tableSplitCell(item.赠品成本_售前损失, item.赠品成本_售中损失, item.赠品成本_售后损失, item.赠品成本_有效成本)}
                        `;
            tbody.appendChild(tr);
        });
        this.#syncTableRows(tbody, details.length);
        foot.innerHTML = '';
        if (details.length <= 1) return;
        const tr = document.createElement('tr');
        tr.innerHTML = `
                    <td class="fw-bold product-col">总计</td>
                    ${this.#giftEffectiveCell(data.赠品成本_有效成本, data.赠品成本_额外缴税)}
                    <td class="text-end">${this.#tableMoney(data.赠品成本_退款后)}</td>
                    ${this.#tableRefundCell(data.赠品成本_总退款损失, data.赠品成本_售前损失, data.赠品成本_售中损失, data.赠品成本_售后损失)}
                    ${this.#tableSplitCell(data.赠品成本_售前损失, data.赠品成本_售中损失, data.赠品成本_售后损失, data.赠品成本_有效成本)}
                    `;
        foot.appendChild(tr);
    }
    /**
     * 三张明细表共用的空态（说明 + 去参数页的链接）
     */
    #tableEmptyHtml(title, desc) {
        return `<div class="rp-table-empty">
                    <div class="rp-table-empty-title"><b>${title}</b></div>
                    <div class="rp-table-empty-desc">${desc}</div>
                    <a class="rp-table-empty-link" href="${this.#paramsPageUrl()}">去参数页添加 →</a>
                </div>`;
    }
    #showEnpenseTable() {
        const tbody = document.getElementById('Report_Container_Expense');
        const foot = document.getElementById('Report_Container_Expense_Foot');
        if (!tbody || !foot) return;
        const perOrder = this.#reportData.modelreportEnpensePerOrder;
        const mnPerOrder = this.#reportData.modelreportEnpenseMNPerOrder;
        const fixed = this.#reportData.modelReportEnpenseFixed;
        tbody.innerHTML = '';
        let rowCount = 0;
        const pushRows = (details, cells) => {
            (details || []).forEach(item => {
                rowCount += 1;
                const tr = document.createElement('tr');
                tr.innerHTML = cells(item);
                tbody.appendChild(tr);
            });
        };
        // 每单支出 / 部分订单支出：结构与商品表一致
        const normalCells = (item) => `
                        <td class="product-col">${item.费用名称}</td>
                        <td class="text-end">${this.#tableMoney(item.费用成本_有效成本)}</td>
                        <td class="text-end">${this.#tableMoney(item.费用成本_退款后)}</td>
                        ${this.#tableRefundCell(item.费用成本_总退款损失, item.费用成本_售前损失, item.费用成本_售中损失, item.费用成本_售后损失)}
                        ${this.#tableSplitCell(item.费用成本_售前损失, item.费用成本_售中损失, item.费用成本_售后损失, item.费用成本_有效成本)}
                        `;
        pushRows(perOrder.明细, normalCells);
        pushRows(mnPerOrder.明细, normalCells);
        // 固定支出：按方案整体计，没有退款三段；第 3/4/5 列显示 —
        pushRows(fixed.明细, (item) => `
                        <td class="product-col">${item.费用名称}</td>
                        <td class="text-end">${this.#tableMoney(item.费用成本)}</td>
                        <td class="text-end">—</td>
                        ${this.#tableRefundCell(null, null, null, null, "固定支出按方案整体计，无退款三段")}
                        ${this.#tableSplitCell(null, null, null, null, "—")}
                        `);
        // 0 行统一空态
        if (rowCount === 0) {
            const table = tbody.closest('table');
            if (table) table.dataset.rows = '0';
            const cardBody = table?.parentElement;
            if (cardBody) cardBody.innerHTML = this.#tableEmptyHtml('本方案没有运营成本', '没有运营成本时总成本只含商品与推广，这一块不用填。');
            return;
        }
        this.#syncTableRows(tbody, rowCount);
        foot.innerHTML = '';
        if (rowCount <= 1) return;
        // 合计：有效成本含固定支出；销售成本 / 退款损失 / 三段只由有退款分段的支出构成
        const totalEffective = perOrder.费用成本_有效成本.plus(mnPerOrder.费用成本_有效成本).plus(fixed.费用成本);
        const totalSale = perOrder.费用成本_退款后.plus(mnPerOrder.费用成本_退款后);
        const totalLoss = perOrder.费用成本_总退款损失.plus(mnPerOrder.费用成本_总退款损失);
        const totalBef = perOrder.费用成本_售前损失.plus(mnPerOrder.费用成本_售前损失);
        const totalIng = perOrder.费用成本_售中损失.plus(mnPerOrder.费用成本_售中损失);
        const totalAft = perOrder.费用成本_售后损失.plus(mnPerOrder.费用成本_售后损失);
        const tr = document.createElement('tr');
        tr.innerHTML = `
                    <td class="fw-bold product-col">总计</td>
                    <td class="text-end">${this.#tableMoney(totalEffective)}</td>
                    <td class="text-end">${this.#tableMoney(totalSale)}</td>
                    ${this.#tableRefundCell(totalLoss, totalBef, totalIng, totalAft)}
                    ${this.#tableSplitCell(totalBef, totalIng, totalAft, totalEffective)}
                    `;
        foot.appendChild(tr);
    }

    #cardLeftStytle(value, element) {
        if (value.greaterThan(0)) {
            element.parentNode.classList.remove("negative", "primary");
            element.parentNode.classList.add("positive");
            element.classList.remove("negative", "primary");
            element.classList.add("positive");
        } else if (value.lessThan(0)) {
            element.parentNode.classList.remove("positive", "primary");
            element.parentNode.classList.add("negative");
            element.classList.remove("positive", "primary");
            element.classList.add("negative");
        }
    }

    #formatProfitHero() {
        const element = document.getElementById("totalProfit");
        const badge = document.getElementById("profit-state");
        if (!element || !this.#reportData) return;
        const num = this.#reportData.modelReportExt.利润.toNumber();
        element.textContent = (num < 0 ? "-¥" : "¥") + Math.abs(num).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        element.classList.toggle("negative", num < 0);
        element.classList.toggle("positive", num >= 0);
        if (badge) {
            badge.textContent = num < 0 ? "亏损" : "盈利";
            badge.classList.toggle("is-loss", num < 0);
            badge.classList.toggle("is-profit", num >= 0);
        }
    }

    /**
     * 打开当前方案的参数页（t31 的跳转逻辑；顶部「调整方案」与页尾动作条共用）
     */
    #openPlanParams() {
        if (!this.#workspace?.id || !this.#planGroup?.id || !this.#planMeta?.id) return;
        // 参数页已由本报告页打开且还活着：只切前台，不再 window.open(url)（同 URL 也会重新导航）
        if (this.#paramsWindow && !this.#paramsWindow.closed) {
            this.#paramsWindow.focus();
            return;
        }
        const url = `/page/planParams/planParams.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`;
        this.#paramsWindow = window.open(url, planWindowName('params', this.#planMeta.id));
        this.#paramsWindow?.focus?.();
    }
    #toggleAnalysisMenu() {
        if (this.#elements.reportAnalysisMenu?.classList.contains('u-hidden')) {
            this.#openAnalysisMenu(false);
        } else {
            this.#closeAnalysisMenu(true);
        }
    }
    #openAnalysisMenu(focusFirst = false) {
        const menu = this.#elements.reportAnalysisMenu;
        const trigger = this.#elements.reportAnalysisMenuBtn;
        if (!menu || !trigger) return;
        menu.classList.remove('u-hidden');
        trigger.setAttribute('aria-expanded', 'true');
        this.#positionAnalysisMenu();
        if (focusFirst) {
            menu.querySelector('[role="menuitem"]')?.focus();
        }
    }
    #closeAnalysisMenu(restoreFocus = false) {
        const menu = this.#elements.reportAnalysisMenu;
        const trigger = this.#elements.reportAnalysisMenuBtn;
        if (!menu) return;
        menu.classList.add('u-hidden');
        trigger?.setAttribute('aria-expanded', 'false');
        menu.style.left = '';
        menu.style.right = '';
        if (restoreFocus) trigger?.focus();
    }
    /**
     * 窄屏下把菜单夹回视口内（CSS 仍是 right:0，这里只做 JS 兜底，不改样式文件）
     */
    #positionAnalysisMenu() {
        const menu = this.#elements.reportAnalysisMenu;
        const trigger = this.#elements.reportAnalysisMenuBtn;
        if (!menu || !trigger || menu.classList.contains('u-hidden')) return;
        menu.style.left = '';
        menu.style.right = '';
        const margin = 12;
        const wrapRect = trigger.parentElement.getBoundingClientRect();
        const menuRect = menu.getBoundingClientRect();
        if (menuRect.left < margin) {
            menu.style.right = 'auto';
            menu.style.left = `${Math.max(margin - wrapRect.left, 0)}px`;
            const shifted = menu.getBoundingClientRect();
            if (shifted.right > window.innerWidth - margin) {
                menu.style.left = 'auto';
                menu.style.right = `${Math.max(margin - (window.innerWidth - wrapRect.right), 0)}px`;
            }
        }
    }
    #openWaterfallDetail() {
        const modal = this.#elements.waterfallDetailModal;
        if (!modal) return;
        this.#waterfallTrigger = document.activeElement;
        showWaterfallDetail(this.#waterfallDetailData, document.getElementById("waterfallDetailChart"));
        modal.classList.remove("u-hidden");
        document.body.style.overflow = "hidden";
        // 焦点进入弹窗，Tab 不穿透
        const closeBtn = this.#elements.waterfallDetailClose;
        closeBtn?.focus();
        this.#modalKeydownHandler = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                this.#closeWaterfallDetail();
                return;
            }
            if (event.key !== 'Tab') return;
            const focusables = [...modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
                .filter((el) => !el.disabled && el.offsetParent !== null);
            if (!focusables.length) {
                event.preventDefault();
                return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', this.#modalKeydownHandler, true);
    }

    #closeWaterfallDetail() {
        const modal = this.#elements.waterfallDetailModal;
        if (!modal) return;
        modal.classList.add("u-hidden");
        document.body.style.overflow = "";
        if (this.#modalKeydownHandler) {
            document.removeEventListener('keydown', this.#modalKeydownHandler, true);
            this.#modalKeydownHandler = null;
        }
        // 焦点回到触发元素
        const trigger = this.#waterfallTrigger;
        this.#waterfallTrigger = null;
        if (trigger && document.contains(trigger)) trigger.focus();
    }

    #switchTreemapTab(tab) {
        const isRefund = tab === "refund";
        this.#elements.treemapTabButtons?.forEach((button) => {
            const active = button.dataset.treemapTab === tab;
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-selected", active ? "true" : "false");
            button.setAttribute("tabindex", active ? "0" : "-1");
        });
        document.getElementById("costStructureList")?.classList.toggle("u-hidden", isRefund);
        document.getElementById("refundCostStructureList")?.classList.toggle("u-hidden", !isRefund);
    }

    #renderTreemapRank(data) {
        const rank = document.getElementById("treemapRank");
        if (!rank || !data) return;
        const children = (data.children || []).slice().sort((a, b) => b.value - a.value);
        const total = children.reduce((sum, item) => sum + Number(item.value || 0), 0) || 1;
        const top = children.slice(0, 5);
        const other = children.slice(5);
        const otherValue = other.reduce((sum, item) => sum + Number(item.value || 0), 0);
        const money = (value) => "¥" + Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        rank.innerHTML = `
            <div class="rp-rank-head"><span>项目</span><span>占比</span></div>
            ${top.map((item) => {
                const rate = Number(item.value || 0) / total * 100;
                return `<div class="rp-rank-item">
                    <div class="rp-rank-top"><span>${item.name}</span><b>${rate.toFixed(1)}%</b></div>
                    <div class="rp-rank-bar"><span style="width:${Math.max(2, rate)}%"></span></div>
                </div>`;
            }).join("")}
            ${other.length ? `<div class="rp-rank-foot"><span>其他 ${other.length} 项</span><span>${money(otherValue)} · ${(otherValue / total * 100).toFixed(1)}%</span></div>` : ""}
        `;
    }


}
// 页面加载完成后初始化
window.addEventListener('DOMContentLoaded', async () => {
    try {
        const planReport = new PlanReportPage({
            createRepositories: (workspaceId) => ({
                workspace: new Repository_Workspace(),
                planGroup: new Repository_PlanGroup(workspaceId),
                planMeta: new Repository_PlanMeta(workspaceId),
                planParams: new Repository_PlanParams(workspaceId),
            }),
            simulationCore: new SimulationCore(),
            elements: PlanReportPage.resolveElements(),
        });
        await planReport.init();

        // // 将实例暴露到全局，方便调试
        // window.planReport = planReport;
    } catch (error) {
        console.error('Failed to initialize planParams:', error);
        alert('方案报告页面初始化失败，请刷新页面重试-2');
    }
});
