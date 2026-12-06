import { Model_PlanParams_Sale } from '../../../domain/plan/Model_PlanParams_Sale.js';
import { Model_PlanParams_Refund } from '../../../domain/plan/Model_PlanParams_Refund.js';
import { Model_PlanParams_Goods } from '../../../domain/plan/Model_PlanParams_Goods.js';
import { Model_PlanParams_Gift } from '../../../domain/plan/Model_PlanParams_Gift.js';

import { Model_PlanParams_Expense_PerOrder } from '../../../domain/plan/Model_PlanParams_Expense_PerOrder.js';
import { Model_PlanParams_Expense_MNPerOrder } from '../../../domain/plan/Model_PlanParams_Expense_MNPerOrder.js';
import { Model_PlanParams_Expense_Fixed } from '../../../domain/plan/Model_PlanParams_Expense_Fixed.js';

import { Model_PlanParams_Advertising } from '../../../domain/plan/Model_PlanParams_Advertising.js';

import { Entity_PlanParams } from '../../../domain/plan/Entity_PlanParams.js';
import { SimulationCore } from '../../../service/SimulationCore.js';
import { buildPlanSummary } from '../../../infrastructure/utils/PlanSummary.js';
import { Repository_Workspace } from '../../../repository/Repository_Workspace.js';
import { Repository_PlanGroup } from '../../../repository/Repository_PlanGroup.js';
import { Repository_PlanMeta } from '../../../repository/Repository_PlanMeta.js';
import { Repository_PlanParams } from '../../../repository/Repository_PlanParams.js';
import LnsawTool from '../../../infrastructure/utils/LnsawTool.js';
import Decimal from '../../../infrastructure/decimal.mjs';
import Money from '../../../infrastructure/Money.js';
import Integer from '../../../infrastructure/Integer.js';
import Percentage from '../../../infrastructure/Percentage.js';

class PlanParamsManager {

    #showToast = {};
    #elements = {};
    #modals = {};
    #repositoryWorkspace = undefined;
    #repositoryPlanGroup = undefined;
    #repositoryPlanMeta = undefined;
    #repositoryPlanParams = undefined;
    #workspace = undefined;
    #planGroup = undefined;
    #planMeta = undefined;
    #previewTimer = null;
    #lastSavedAt = null;
    #isDirty = false;
    /**
     * 构造函数
     */
    constructor() {
        console.log("%c PlanParamsManager构造函数被调用 ", "color: green; font-weight: bold;", performance.now());

        this.#initializeShowToast();
    }

    /**
     * 初始化提示信息函数
     */
    #initializeShowToast() {
        this.#showToast = {
            success: (message, delay = 2000) => LnsawTool.showToast(message, 'success', delay),
            warning: (message, delay = 2000) => LnsawTool.showToast(message, 'warning', delay),
            error: (message, delay = 2000) => LnsawTool.showToast(message, 'danger', delay),
            info: (message, delay = 2000) => LnsawTool.showToast(message, 'info', delay),
        };
    }

    // 私有方法：规范数字字符串（移除 ¥ ￥ % 中英文逗号 空白，支持括号负号）
    // 实际上被大量使用，只是被封装在 GetParams 等块里的方式使用，IDE可能看不到引用。
    #sanitizeNumberString(input) {
        if (input === null || input === undefined) return '';
        let s = String(input).trim();

        // 处理括号表示的负数 (123.45) => -123.45
        const paren = s.match(/^\((.*)\)$/);
        if (paren) s = '-' + paren[1].trim();

        // 删除货币符号、百分号、中英文逗号、以及各种空白（包括 NBSP）
        s = s.replace(/[¥￥%\u00A0\s,，]+/g, '');

        // 仅保留数字、小数点和前导符号
        s = s.replace(/[^0-9.+\-]/g, '');

        // 若有多个小数点，仅保留第一个
        const parts = s.split('.');
        if (parts.length > 2) {
            s = parts.shift() + '.' + parts.join('');
        }

        // 规整多个符号为单个前导符号
        s = s.replace(/^(?:[+-])+/g, (m) => m.slice(-1));

        return s;
    }

    // 标题区吸顶：滚动后压缩成一条，保留方案名上下文
    #initStickyHead() {
        let compact = false;
        const head = document.querySelector(".pp-head");
        const layout = document.querySelector(".pp-layout");
        let expandedTop = 0;
        const measureExpandedTop = () => {
            if (!layout) return;
            const padding = parseFloat(getComputedStyle(layout).paddingTop) || 0;
            expandedTop = Math.round(layout.getBoundingClientRect().top + window.scrollY + padding);
        };
        const updateStickyTop = () => {
            // 压缩后固定吸在标题下方；压缩过程统一过渡到终点，避免中途改目标值造成二次跳动
            const top = compact ? 144 : expandedTop;
            document.documentElement.style.setProperty("--pp-sticky-top", `${top}px`);
        };
        const apply = (next) => {
            if (next === compact) return;
            compact = next;
            document.body.classList.toggle("pp-head-compact", compact);
            requestAnimationFrame(updateStickyTop);
            setTimeout(updateStickyTop, 240);
        };
        const onScroll = () => {
            const y = window.scrollY;
            // 迟滞区间：收紧用 96，恢复用 40，避免在阈值附近来回触发
            if (!compact && y > 96) apply(true);
            else if (compact && y < 40) apply(false);
            updateStickyTop();
        };
        const onResize = () => {
            measureExpandedTop();
            updateStickyTop();
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onResize, { passive: true });
        head?.addEventListener("transitionend", updateStickyTop);
        measureExpandedTop();
        updateStickyTop();
        onScroll();
        requestAnimationFrame(() => document.body.classList.add("pp-sticky-ready"));
    }
    // 数字输入：最多两位小数，输入时就拦截多余位数；失焦只补零、不四舍五入
    #initDecimalFormatting() {
        const decimalsOf = (input) => {
            const step = Number(input.step);
            return Number(input.dataset.decimals ?? (step > 0 && step < 1 ? 2 : 0));
        };
        const sanitize = (input) => {
            if (!input || input.value === "") return;
            const decimals = decimalsOf(input);
            let value = input.value.replace(/[^\d.]/g, "");
            if (decimals === 0) {
                value = value.replace(/\./g, "");
            } else {
                const parts = value.split(".");
                value = parts[0] + (parts.length > 1 ? "." + parts.slice(1).join("").slice(0, decimals) : "");
            }
            if (value !== input.value) input.value = value;
        };
        const pad = (input) => {
            if (!input || input.value === "") return;
            const decimals = decimalsOf(input);
            if (!decimals) return;
            const parts = input.value.split(".");
            const integer = parts[0] || "0";
            const fraction = (parts[1] || "").padEnd(decimals, "0").slice(0, decimals);
            const next = integer + "." + fraction;
            if (next !== input.value) input.value = next;
        };
        document.querySelectorAll('input[type="number"]').forEach(pad);

        // 记录选区：全选后直接输入时，应允许覆盖原值，而不是被小数位拦截
        document.addEventListener("select", (event) => {
            const input = event.target;
            if (input?.matches?.('input[type="number"]')) input.dataset.hasSelection = "1";
        }, true);
        document.addEventListener("pointerdown", (event) => {
            const input = event.target;
            if (input?.matches?.('input[type="number"]')) input.dataset.hasSelection = "0";
        }, true);

        // 输入时拦截：整数不允许小数点，小数最多两位；有选区时先放行覆盖
        document.addEventListener("keydown", (event) => {
            const input = event.target;
            if (!input?.matches?.('input[type="number"]')) return;
            if (["e", "E", "+", "-"].includes(event.key)) { event.preventDefault(); return; }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
                input.dataset.hasSelection = "1";
                return;
            }
            const hasSelection = input.dataset.hasSelection === "1";
            const decimals = decimalsOf(input);
            if (event.key === ".") {
                if (decimals === 0 || (!hasSelection && input.value.includes("."))) event.preventDefault();
                input.dataset.hasSelection = "0";
                return;
            }
            if (/^\d$/.test(event.key)) {
                if (hasSelection) {
                    input.dataset.hasSelection = "0";
                    return;
                }
                const parts = input.value.split(".");
                if (decimals > 0 && parts.length > 1 && parts[1].length >= decimals) event.preventDefault();
            }
        }, true);

        // 粘贴/自动填充兜底：截断到允许的小数位
        document.addEventListener("input", (event) => {
            const input = event.target;
            if (!input?.matches?.('input[type="number"]')) return;
            input.dataset.hasSelection = "0";
            sanitize(input);
        }, true);

        // 失焦补零，不做四舍五入
        document.addEventListener("blur", (event) => {
            if (event.target?.matches?.('input[type="number"]')) pad(event.target);
        }, true);
    }
    // 修正历史遗留的错误 label for，保证点击标签能聚焦对应输入框
    #fixLabelAssociations() {
        document.querySelectorAll('label[for]').forEach((label) => {
            if (document.getElementById(label.htmlFor)) return;
            const field = label.parentElement?.querySelector('input:not([type="radio"]):not([type="checkbox"]), select, textarea');
            if (field?.id) label.htmlFor = field.id;
        });
    }

    async initialize() {
        console.log("%c PlanParamsManager初始化开始 ", "color: green; font-weight: bold;", performance.now());
        this.#initializeElements();
        this.#fixLabelAssociations();
        console.log("%c 元素初始化完成 ", "color: green; font-weight: bold;", performance.now());
        this.#initializeModals();
        console.log("%c 模态框初始化完成 ", "color: green; font-weight: bold;", performance.now());
        this.#initializeEventListeners();
        console.log("%c 事件监听初始化完成 ", "color: green; font-weight: bold;", performance.now());
        await this.#initPlanParams();
        this.#initDecimalFormatting();
        this.#ensureTableEmptyStates();
        this.#initLiveSummary();
        this.#initStepNav();
        this.#initStickyHead();
        console.log("%c PlanParamsManager初始化完成 ", "color: green; font-weight: bold;", performance.now());


        const navigationEntry = performance.getEntriesByType('navigation')[0];
        console.log('导航开始时间:', navigationEntry.startTime);
        console.log('DOMContentLoaded 事件触发时间:', navigationEntry.domContentLoadedEventStart);
        console.log('页面加载完成时间:', navigationEntry.loadEventStart);
    }
    /**
     * 将DOM元素转为DOM对象
     */
    #initializeElements() {
        const elements_id = {
            savePlanParams: 'savePlanParams',
            goReport: 'goReport',


            goodsContainer: 'goodsContainer',
            addGoodsBtn: 'addGoodsBtn',
            giftContainer: 'giftContainer',
            addGiftBtn: 'addGiftBtn',
            expensePerOrderContainer: 'expensePerOrderContainer',
            addexpensePerOrderBtn: 'addexpensePerOrderBtn',
            expenseMNPerOrderContainer: 'expenseMNPerOrderContainer',
            addexpenseMNPerOrderBtn: 'addexpenseMNPerOrderBtn',
            expenseFixedContainer: 'expenseFixedContainer',
            addexpenseFixedBtn: 'addexpenseFixedBtn',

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
     * 初始化模态框
     */
    #initializeModals() {
        // 初始化所有模态框（原生实现）
        const modalIds = [
            'paramsModal_Goods',
            'paramsModal_Gift',
            'paramsModal_ExpensePerOrder',
            'paramsModal_ExpenseMNPerOrder',
            'paramsModal_ExpenseFixed',
        ];

        for (const id of modalIds) {
            const element = document.getElementById(id);
            if (element) {
                this.#modals[id] = ui.modal(element);

                element.addEventListener('hide.ui.modal', () => {
                    //清理焦点
                    document.activeElement.blur();

                    this.Goods.editingRow = null;
                    this.Gift.editingRow = null;
                    this.Expense_PerOrder.editingRow = null;
                    this.Expense_MNPerOrder.editingRow = null;
                    this.Expense_Fixed.editingRow = null;
                });

                element.addEventListener('hidden.ui.modal', () => {
                    //重置表单
                    element.querySelector('form').reset();
                });

                element.addEventListener('shown.ui.modal', () => {
                    //聚焦第一个输入框
                    const firstInput = element.querySelector('form input, form select, form textarea');
                    if (firstInput) {
                        firstInput.focus();
                    }

                    //如果element是paramsModal_ExpensePerOrder,调用this.Expense_PerOrder.initSelectOptions()
                    if (id === 'paramsModal_ExpensePerOrder') {
                        this.Expense_PerOrder.initSelectOptions(this);
                    }

                    //如果element是paramsModal_ExpenseMNPerOrder,调用this.Expense_MNPerOrder.initSelectOptions()
                    if (id === 'paramsModal_ExpenseMNPerOrder') {
                        this.Expense_MNPerOrder.initSelectOptions(this);
                    }

                    if (id === 'paramsModal_ExpenseFixed') {
                        this.Expense_Fixed.initSelectOptions(this);
                    }
                });
            }
        }
    }
    /**
     * 设置事件监听
     */
    #initializeEventListeners() {
        // 使用Map和forEach优化事件监听设置
        const clickListeners = new Map([
            ['savePlanParams', () => this.#saveParamsData()],
            ['goReport', () => this.#goReport()],

            ['addGoodsBtn', () => this.Goods.addRow(this)],
            ['addGiftBtn', () => this.Gift.addRow(this)],
            ['addexpensePerOrderBtn', () => this.Expense_PerOrder.addRow(this)],
            ['addexpenseMNPerOrderBtn', () => this.Expense_MNPerOrder.addRow(this)],
            ['addexpenseFixedBtn', () => this.Expense_Fixed.addRow(this)],


        ]);

        for (const [elementKey, handler] of clickListeners) {
            this.#elements[elementKey]?.addEventListener('click', handler);
        }
    }
    async #goReport() {
        // 先保存并等待落库完成，避免「报告页读到的还是旧参数」的竞态
        const saved = await this.#saveParamsData();
        if (!saved) {
            this.#showToast.error('参数未保存成功，未打开报告页', 4000);
            return;
        }
        // 然后跳转到报告页面，传递 workspaceId, groupId, planId 参数，用open的方式打开页面
        const urlParams = new URLSearchParams(window.location.search);
        const workspaceId = urlParams.get('workspaceId');
        const groupId = urlParams.get('groupId');
        const planId = urlParams.get('planId');
        const reportUrl = `/page/planReport/planReport.html?workspaceId=${encodeURIComponent(workspaceId)}&groupId=${encodeURIComponent(groupId)}&planId=${encodeURIComponent(planId)}`;
        window.open(reportUrl, '_blank');
    }

    money(v) {
        return '¥' + LnsawTool.NumberTools.toMoney(Number(v) || 0, 2);
    }

    numFmt(v) {
        return LnsawTool.NumberTools.toFixed(Number(v) || 0, 0);
    }

    pctFmt(v) {
        return LnsawTool.NumberTools.toFixed(Number(v) || 0, 2) + '%';
    }

    async #initPlanParams() {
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
        // 可以关闭 repositoryWorkspace了，因为不需要了
        this.#repositoryWorkspace.close();
        // 当this.#workspace存在时，初始化其他repository,否则不执行任何操作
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
                    //加载方案数据的逻辑
                    await this.#repositoryPlanParams.getPlanParamsById(this.#planMeta.id)
                        .then((planParams) => {
                            // 更新页面标题与面包屑
                            const titleElement = document.querySelector('.main-title');
                            if (titleElement) {
                                titleElement.textContent = `${this.#workspace.name} → ${this.#planGroup.name}`;
                            }
                            const pageTitle = document.getElementById('pp-title');
                            if (pageTitle) pageTitle.textContent = this.#planMeta.name;
                            const crumbs = document.getElementById('pp-crumbs');
                            if (crumbs) {
                                crumbs.textContent = `${this.#workspace.name} / ${this.#planGroup.name} / ${this.#planMeta.name}`;
                            }
                            if (planParams) {
                                this.#loadPlanParams(planParams);
                                try { window.ecomplanDebug?.publish({ data: planParams.toSerializable() }); } catch (e) { }
                            } else {
                                window.ecomplanDebug?.publish({ data: null, note: '新方案：尚无已保存参数' });
                            }
                        });
                    console.log("%c 方案参数加载完成：", "color: green; font-weight: bold;", performance.now());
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
        document.body.innerHTML = '<div style="text-align:center; margin-top:50px;"><h2>方案不存在，或已被移除。</h2></div>';
        window.ecomplanDebug?.fail('方案不存在，或已被移除。');
    }

    async #saveParamsData() {
        try {
            let paramsData = this.#getParams();
            console.log("收集的参数", paramsData);

            try {
                await this.#repositoryPlanParams.savePlanParams(paramsData);
                this.#showToast.success('方案参数保存成功！', 3000);
                await this.#updatePlanSummary(paramsData);
                this.#lastSavedAt = new Date();
                this.#isDirty = false;
                this.#updateSaveStatus();
                this.#schedulePreview(0);
                try { window.ecomplanDebug?.publish({ data: paramsData.toSerializable() }); } catch (e) { }
                return true;
            } catch (saveError) {
                this.#showToast.error(`保存方案参数时出错：${saveError.message}`, 5000);
                return false;
            }

        } catch (error) {
            console.error("保存参数失败:", error && error.message ? error.message : error);
        }
    }

    /**
     * 左侧步骤导航：从分区标题生成 01–07，滚动高亮。
     */
    #initStepNav() {
        const list = document.getElementById("pp-steps");
        const cards = [...document.querySelectorAll(".pp-form .params-card")];
        if (!list || cards.length === 0) return;
        list.innerHTML = "";
        // 点击步骤后的目标：即使页面已经到底，也优先高亮用户点的那一步
        let clickTarget = null;
        cards.forEach((card, index) => {
            const title = card.querySelector(".card-title")?.textContent.trim() || `第 ${index + 1} 步`;
            const id = `pp-sec-${index + 1}`;
            card.id = id;
            const li = document.createElement("li");
            li.innerHTML = `<a href="#${id}"><span class="n">${String(index + 1).padStart(2, "0")}</span><span class="t"></span></a>`;
            li.querySelector(".t").textContent = title;
            li.querySelector("a").addEventListener("click", (event) => {
                event.preventDefault();
                clickTarget = index;
                setActive(index);
                card.scrollIntoView({ behavior: "smooth", block: "start" });
            });
            list.appendChild(li);
        });

        const items = [...list.children];
        const setActive = (index) => items.forEach((li, i) => li.classList.toggle("active", i === index));
        setActive(0);

        // 按滚动位置判断当前步骤：取吸顶标题下方最近的一个模块
        const head = document.querySelector(".pp-head");
        let raf = 0;
        const syncActive = () => {
            raf = 0;
            const line = (head?.getBoundingClientRect().bottom || 0) + 24;
            let active = 0;
            // 页面已经到底时，最后几个模块通常到不了判断线，直接高亮最后一步
            const scrollable = document.documentElement.scrollHeight > window.innerHeight + 2;
            const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
            if (scrollable && atBottom) {
                active = clickTarget ?? cards.length - 1;
            } else {
                cards.forEach((card, index) => {
                    if (card.getBoundingClientRect().top <= line) active = index;
                });
            }
            setActive(active);
        };
        const onScroll = () => {
            if (!raf) raf = requestAnimationFrame(syncActive);
        };
        // 用户自己滚动/点击页面后，取消“点击目标”优先，恢复按位置判断
        const clearClickTarget = () => { clickTarget = null; };
        window.addEventListener("wheel", clearClickTarget, { passive: true });
        window.addEventListener("touchstart", clearClickTarget, { passive: true });
        window.addEventListener("pointerdown", (event) => {
            if (!event.target.closest?.("#pp-steps")) clearClickTarget();
        }, true);
        window.addEventListener("keydown", (event) => {
            if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) clearClickTarget();
        }, true);
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll, { passive: true });
        syncActive();
    }
    /**
     * 实时结论：监听表单/表格变化，用 SimulationCore 即时计算（不落库、不写摘要）。
     */
    #initLiveSummary() {
        const root = document.querySelector("main.params-container");
        if (!root) return;
        const update = () => this.#schedulePreview();
        const markDirty = () => {
            this.#isDirty = true;
            this.#updateSaveStatus();
            update();
        };
        root.addEventListener("input", markDirty);
        root.addEventListener("change", markDirty);

        // 表格行由按钮增删，监听容器变化
        const containers = ["goodsContainer", "giftContainer", "expensePerOrderContainer", "expenseMNPerOrderContainer", "expenseFixedContainer"];
        containers.forEach((key) => {
            const el = this.#elements[key];
            if (el) new MutationObserver(() => { this.#ensureTableEmptyStates(); markDirty(); }).observe(el, { childList: true });
        });
        this.#schedulePreview(0);
    }

    // 空表时给出一行提示，避免只剩表头
    #ensureTableEmptyStates() {
        const tables = [
            [this.#elements.goodsContainer, '还没有商品，点右上角「新增商品」添加'],
            [this.#elements.giftContainer, '还没有赠品，点右上角「新增赠品」添加'],
            [this.#elements.expensePerOrderContainer, '还没有每单支出，点右上角「新增支出」添加'],
            [this.#elements.expenseMNPerOrderContainer, '还没有部分订单支出，点右上角「新增支出」添加'],
            [this.#elements.expenseFixedContainer, '还没有固定支出，点右上角「新增支出」添加'],
        ];
        tables.forEach(([tbody, text]) => {
            if (!tbody) return;
            const dataRows = [...tbody.querySelectorAll('tr')].filter((tr) => !tr.classList.contains('table-empty-row'));
            const placeholder = tbody.querySelector('.table-empty-row');
            if (dataRows.length === 0) {
                if (!placeholder) {
                    const table = tbody.closest('table');
                    const cols = table?.tHead?.rows?.[0]?.cells.length || 1;
                    const tr = document.createElement('tr');
                    tr.className = 'table-empty-row';
                    const td = document.createElement('td');
                    td.colSpan = cols;
                    td.textContent = text;
                    tr.appendChild(td);
                    tbody.appendChild(tr);
                }
            } else if (placeholder) {
                placeholder.remove();
            }
        });
    }

    #schedulePreview(delay = 800) {
        clearTimeout(this.#previewTimer);
        this.#previewTimer = setTimeout(() => this.#updatePreview(), delay);
    }

    // 保存状态：方案未修改 / 方案已保存 / 方案有修改
    #updateSaveStatus() {
        const el = document.getElementById("pp-summary-status");
        if (!el) return;
        el.classList.remove("is-saved", "is-dirty", "is-unsaved");
        if (this.#isDirty) {
            el.textContent = "方案有修改";
            el.classList.add("is-dirty");
        } else if (this.#lastSavedAt) {
            el.textContent = "方案已保存";
            el.classList.add("is-saved");
        } else {
            el.textContent = "方案未修改";
            el.classList.add("is-unsaved");
        }
    }

    #updatePreview() {
        const ids = ["pp-summary-profit", "pp-summary-cost-profit-rate", "pp-summary-profit-rate", "pp-summary-ad-return-rate", "pp-summary-revenue", "pp-summary-total-cost"];
        const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
        const compactMoney = (value) => {
            if (value === null || value === undefined) return "—";
            const num = Number(value);
            const abs = Math.abs(num);
            const fixed = (n) => n.toFixed(2);
            let body;
            if (abs >= 1e8) body = fixed(abs / 1e8) + "亿";
            else if (abs >= 1e4) {
                const wan = fixed(abs / 1e4);
                body = Number(wan) >= 10000 ? fixed(abs / 1e8) + "亿" : wan + "万";
            } else body = abs.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            return (num < 0 ? "-¥" : "¥") + body;
        };
        const pct = (value) => value === null ? "—" : (Number(value) * 100).toFixed(2) + "%";
        const block = this.#getPreviewBlockReason();
        if (block) {
            ids.forEach((id) => setText(id, "—"));
            setText("pp-summary-profit", "待计算");
            document.getElementById("pp-summary-profit")?.classList.remove("is-negative");
            setText("pp-preview-hint", `下一步 · ${block}`);
            this.#updateSaveStatus();
            return;
        }
        try {
            const entity = this.#getParams(true);
            const report = new SimulationCore().runSimulation(entity);
            const summary = buildPlanSummary(report);
            const profitEl = document.getElementById("pp-summary-profit");
            setText("pp-summary-profit", compactMoney(summary.profit));
            if (profitEl) profitEl.classList.toggle("is-negative", summary.profit !== null && Number(summary.profit) < 0);
            setText("pp-summary-cost-profit-rate", pct(summary.costProfitRate));
            setText("pp-summary-profit-rate", pct(summary.profitRate));
            setText("pp-summary-ad-return-rate", pct(summary.adReturnRate));
            setText("pp-summary-revenue", compactMoney(summary.revenue));
            setText("pp-summary-total-cost", compactMoney(summary.totalCost));
            setText("pp-preview-hint", "");
            this.#updateSaveStatus();
        } catch (error) {
            console.debug("实时预览计算失败:", error && error.message ? error.message : error);
            ids.forEach((id) => setText(id, "—"));
            setText("pp-summary-profit", "待计算");
            document.getElementById("pp-summary-profit")?.classList.remove("is-negative");
            setText("pp-preview-hint", error && error.message ? `待完善 · ${error.message}` : "待完善 · 请检查输入");
            this.#updateSaveStatus();
        }
    }

    // 预览前先检查必填项，给出下一步提示
    #getPreviewBlockReason() {
        const price = Number(document.getElementById("sale_price")?.value);
        if (!price || price <= 0) return "填写售价";
        const quantity = Number(document.getElementById("sale_Number")?.value);
        if (!quantity || !Number.isInteger(quantity) || quantity <= 0) return "填写目标单量";
        const rows = [...(this.#elements.goodsContainer?.querySelectorAll("tr") || [])].filter((tr) => !tr.classList.contains("table-empty-row"));
        if (rows.length === 0) return "添加商品信息";
        return "";
    }
    /**
     * 保存参数后，把计算结果的摘要写进方案元数据，供工作台直接展示。
     * 失败不影响参数保存本身。
     */
    async #updatePlanSummary(paramsData) {
        try {
            if (!this.#planMeta || !this.#repositoryPlanMeta) return;
            const report = new SimulationCore().runSimulation(paramsData);
            this.#planMeta.summary = buildPlanSummary(report);
            await this.#repositoryPlanMeta.savePlanMeta(this.#planMeta);
        } catch (error) {
            console.warn('更新方案摘要失败（不影响参数保存）', error);
        }
    }

    #getParams(silent = false) {
        try {
            const entity = new Entity_PlanParams({ id: this.#planMeta.id || crypto.randomUUID() });
            entity.modelPlanParamsSale = this.GetParams.getParams_Sale();
            entity.modelPlanParamsRefund = this.GetParams.getParams_Refund();
            entity.modelPlanParamsAdvertising = this.GetParams.getParams_Advertising();

            entity.modelPlanParamsGoods = this.GetParams.getParams_Goods(this);
            entity.modelPlanParamsGift = this.GetParams.getParams_Gift(this);
            entity.modelPlanParamsExpensePerOrder = this.GetParams.getParams_Expense_PerOrder(this);
            entity.modelPlanParamsExpenseMNPerOrder = this.GetParams.getParams_Expense_MNPerOrder(this);
            entity.modelPlanParamsExpenseFixed = this.GetParams.getParams_Expense_Fixed(this);
            return entity;
        } catch (error) {
            if (!silent) this.#showToast.error(`错误：${error.message}`, 5000);
            throw error;
        }
    }

    #loadPlanParams(planParams) {

        // 填充销售参数
        if (planParams.modelPlanParamsSale) {
            document.getElementById("sale_price").value = Number(planParams.modelPlanParamsSale.salePrice).toFixed(2);
            document.getElementById("sale_method_cost").checked = (planParams.modelPlanParamsSale.method === "cost");
            document.getElementById("sale_method_fair").checked = (planParams.modelPlanParamsSale.method === "fair");
            document.getElementById("sale_Number").value = planParams.modelPlanParamsSale.payOrderQuantity.toString();
        }
        // 填充退款参数
        if (planParams.modelPlanParamsRefund) {
            document.getElementById("refund_bef_per").value = Number(planParams.modelPlanParamsRefund.refundBefPer.times(100)).toFixed(2);
            document.getElementById("refund_ing_per").value = Number(planParams.modelPlanParamsRefund.refundIngPer.times(100)).toFixed(2);
            document.getElementById("refund_aft_per").value = Number(planParams.modelPlanParamsRefund.refundAftPer.times(100)).toFixed(2);
        }
        // 填充广告参数
        if (planParams.modelPlanParamsAdvertising) {
            document.getElementById("advertising_name").value = planParams.modelPlanParamsAdvertising.name;
            document.getElementById("advertising_roi").value = Number(planParams.modelPlanParamsAdvertising.roi).toFixed(2);
            document.getElementById("advertising_rate").value = Number(planParams.modelPlanParamsAdvertising.inputRate.times(100)).toFixed(2);
            document.getElementById("advertising_refund_bef_rec").value = Number(planParams.modelPlanParamsAdvertising.refundBefRec.times(100)).toFixed(2);
            document.getElementById("advertising_refund_ing_rec").value = Number(planParams.modelPlanParamsAdvertising.refundIngRec.times(100)).toFixed(2);
            document.getElementById("advertising_refund_aft_rec").value = Number(planParams.modelPlanParamsAdvertising.refundAftRec.times(100)).toFixed(2);
        }

        // 填充物资参数（传入当前实例作为 owner，以便 loadParams 能使用类方法）
        this.Goods.loadParams(planParams.modelPlanParamsGoods || [], this);
        this.Gift.loadParams(planParams.modelPlanParamsGift || [], this);
        this.Expense_PerOrder.loadParams(planParams.modelPlanParamsExpensePerOrder || [], this);
        this.Expense_MNPerOrder.loadParams(planParams.modelPlanParamsExpenseMNPerOrder || [], this);
        this.Expense_Fixed.loadParams(planParams.modelPlanParamsExpenseFixed || [], this);

    }

    GetParams = {
        getParams_Sale() {
            let 售价 = document.getElementById("sale_price").value;
            let 类型 = document.getElementById("sale_method_cost").checked ? "cost" : "fair";
            let 单量 = document.getElementById("sale_Number").value;

            if (!售价 || isNaN(售价) || Number(售价) <= 0) {
                throw new Error("请输入有效的正数作为售价");
            }

            if (!单量 || isNaN(单量) || !Number.isInteger(Number(单量)) || Number(单量) <= 0) {
                throw new Error("请输入有效的正整数作为单量");
            }

            return new Model_PlanParams_Sale({ salePrice: 售价, method: 类型, payOrderQuantity: 单量 });
        },
        getParams_Refund() {
            let refundBefPer = Decimal(document.getElementById("refund_bef_per").value || 0).div(100);
            let refundIngPer = Decimal(document.getElementById("refund_ing_per").value || 0).div(100);
            let refundAftPer = Decimal(document.getElementById("refund_aft_per").value || 0).div(100);

            if (!refundBefPer.isFinite() || refundBefPer.lessThan(0) || refundBefPer.greaterThan(1)) {
                throw new Error("请输入有效的售前退款比例（0-100%）");
            }
            if (!refundIngPer.isFinite() || refundIngPer.lessThan(0) || refundIngPer.greaterThan(1)) {
                throw new Error("请输入有效的售中退款比例（0-100%）");
            }
            if (!refundAftPer.isFinite() || refundAftPer.lessThan(0) || refundAftPer.greaterThan(1)) {
                throw new Error("请输入有效的售后退款比例（0-100%）");
            }

            if (refundBefPer.plus(refundIngPer).plus(refundAftPer).greaterThan(1)) {
                throw new Error("退款比例总和不能超过100%");
            }

            return new Model_PlanParams_Refund({
                refundBefPer: refundBefPer,
                refundIngPer: refundIngPer,
                refundAftPer: refundAftPer
            });
        },
        getParams_Advertising() {
            let advertisingName = document.getElementById("advertising_name").value;
            let advertisingRoi = document.getElementById("advertising_roi").value;
            let advertisingRate = Decimal(document.getElementById("advertising_rate").value || 0).div(100);
            let advertisingRefundBefRec = Decimal(document.getElementById("advertising_refund_bef_rec").value || 0).div(100);
            let advertisingRefundIngRec = Decimal(document.getElementById("advertising_refund_ing_rec").value || 0).div(100);
            let advertisingRefundAftRec = Decimal(document.getElementById("advertising_refund_aft_rec").value || 0).div(100);

            if (!advertisingName || advertisingName.trim() === '') {
                return null; // 广告名称为空时，返回null表示不使用广告参数
            }
            if (!advertisingRoi || isNaN(advertisingRoi) || Number(advertisingRoi) <= 0) {
                throw new Error("请输入有效的广告ROI");
            }
            if (isNaN(advertisingRate) || Number(advertisingRate) < 0 || Number(advertisingRate) > 100) {
                throw new Error("请输入有效的广告税率（0-100%）");
            }
            if (isNaN(advertisingRefundBefRec) || Number(advertisingRefundBefRec) < 0 || Number(advertisingRefundBefRec) > 1) {
                throw new Error("请输入有效的广告售前回收率（0-100%）");
            }
            if (isNaN(advertisingRefundIngRec) || Number(advertisingRefundIngRec) < 0 || Number(advertisingRefundIngRec) > 1) {
                throw new Error("请输入有效的广告售中回收率（0-100%）");
            }
            if (isNaN(advertisingRefundAftRec) || Number(advertisingRefundAftRec) < 0 || Number(advertisingRefundAftRec) > 1) {
                throw new Error("请输入有效的广告售后回收率（0-100%）");
            }

            return new Model_PlanParams_Advertising({
                name: advertisingName,
                roi: advertisingRoi,
                inputRate: advertisingRate,
                refundBefRec: advertisingRefundBefRec,
                refundIngRec: advertisingRefundIngRec,
                refundAftRec: advertisingRefundAftRec
            });
        },
        getParams_Goods(that) {
            let goods = [];
            that.#elements.goodsContainer.querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 4) return;

                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';

                const name = text(0);
                if (!name) return; // 跳过空名称的行

                const numRaw = that.#sanitizeNumberString(text(1));
                const purchaseAmountRaw = item.dataset.purchaseAmount || 0;
                const purchaseQuantityRaw = item.dataset.purchaseQuantity || 0;
                const valueIncTaxRaw = that.#sanitizeNumberString(text(2));
                const valueExcTaxRaw = that.#sanitizeNumberString(text(3));
                const fairValueRaw = that.#sanitizeNumberString(text(4));

                const inputRateRaw = that.#sanitizeNumberString(text(5));
                const outputRateRaw = that.#sanitizeNumberString(text(6));

                const refundBefRaw = that.#sanitizeNumberString(text(7));
                const refundIngRaw = that.#sanitizeNumberString(text(8));
                const refundAftRaw = that.#sanitizeNumberString(text(9));

                // 构建 DTO，保留原始字符串或解析为 Decimal（Model 会使用 ValidateUtils.decimal/decimalRange 进行最终校验）
                const dto = {
                    name: name,
                    quantity: numRaw || 1,
                    purchaseAmount: purchaseAmountRaw || 0,
                    purchaseQuantity: purchaseQuantityRaw || 0,
                    valueIncTax: valueIncTaxRaw || 0,
                    valueExcTax: valueExcTaxRaw || 0,
                    // 税率与回收率统一以 0-1 小数表示（如果单元格为空则不传，Model 会使用默认值）
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    outputRate: outputRateRaw ? (new Decimal(outputRateRaw)).div(100) : inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    fairValue: fairValueRaw || 0,
                    refundBefRec: refundBefRaw ? (new Decimal(refundBefRaw)).div(100) : undefined,
                    refundIngRec: refundIngRaw ? (new Decimal(refundIngRaw)).div(100) : undefined,
                    refundAftRec: refundAftRaw ? (new Decimal(refundAftRaw)).div(100) : undefined,
                };

                try {
                    const rowData = new Model_PlanParams_Goods(dto);
                    goods.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    that.#showToast.warning(`跳过商品行（${name}）：${e.message}`, 5000);
                }
            });
            return goods;
        },
        getParams_Gift(that) {
            let gifts = [];
            that.#elements.giftContainer.querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 4) return;

                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';

                const name = text(0);
                if (!name) return; // 跳过空名称的行

                const numRaw = that.#sanitizeNumberString(text(1));
                const purchaseAmountRaw = item.dataset.purchaseAmount || 0;
                const purchaseQuantityRaw = item.dataset.purchaseQuantity || 0;
                const valueIncTaxRaw = that.#sanitizeNumberString(text(2));
                const valueExcTaxRaw = that.#sanitizeNumberString(text(3));
                const fairValueRaw = that.#sanitizeNumberString(text(4));

                const inputRateRaw = that.#sanitizeNumberString(text(5));
                const outputRateRaw = that.#sanitizeNumberString(text(6));

                const refundBefRaw = that.#sanitizeNumberString(text(7));
                const refundIngRaw = that.#sanitizeNumberString(text(8));
                const refundAftRaw = that.#sanitizeNumberString(text(9));

                const subjectTypeRaw = text(10);

                // 构建 DTO，保留原始字符串或解析为 Decimal（Model 会使用 ValidateUtils.decimal/decimalRange 进行最终校验）
                const dto = {
                    name: name,
                    quantity: numRaw || 1,
                    purchaseAmount: purchaseAmountRaw || 0,
                    purchaseQuantity: purchaseQuantityRaw || 0,
                    valueIncTax: valueIncTaxRaw || 0,
                    valueExcTax: valueExcTaxRaw || 0,
                    // 税率与回收率统一以 0-1 小数表示（如果单元格为空则不传，Model 会使用默认值）
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    outputRate: outputRateRaw ? (new Decimal(outputRateRaw)).div(100) : inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    fairValue: fairValueRaw || 0,
                    refundBefRec: refundBefRaw ? (new Decimal(refundBefRaw)).div(100) : undefined,
                    refundIngRec: refundIngRaw ? (new Decimal(refundIngRaw)).div(100) : undefined,
                    refundAftRec: refundAftRaw ? (new Decimal(refundAftRaw)).div(100) : undefined,
                    subjectType: subjectTypeRaw || '其他',
                };

                try {
                    const rowData = new Model_PlanParams_Gift(dto);
                    gifts.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    that.#showToast.warning(`跳过礼品行（${name}）：${e.message}`, 5000);
                }
            });
            return gifts;
        },
        getParams_Expense_PerOrder(that) {
            let expenses = [];
            that.#elements.expensePerOrderContainer.querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 2) return;
                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';

                const name = text(0);
                if (!name) return; // 跳过空名称的行
                const amountRaw = that.#sanitizeNumberString(text(1));
                const inputRateRaw = that.#sanitizeNumberString(text(2));
                const typeText = text(3);
                const baseRaw = text(4);
                const baseHaveTaxText = text(5);
                const refundBefRaw = that.#sanitizeNumberString(text(6));
                const refundIngRaw = that.#sanitizeNumberString(text(7));
                const refundAftRaw = that.#sanitizeNumberString(text(8));

                // 解析计费类型：显示文本到内部值 ('num'|'per')
                const valueType = (typeText === '固定金额') ? 'num' : 'per';
                if (valueType === 'per' && (!baseRaw || baseRaw === '-')) {
                    // 百分比支出必须有来源字段，否则计算侧会静默算出 0
                    throw new Error(`「${name}」是百分比支出，但没有选择「来源字段」；请选择来源字段后再保存。`);
                }

                const baseHaveTax = (baseHaveTaxText === '含税');

                // 构建 DTO，按 Model_PlanParams_Expense_PerOrder 的字段要求传递
                const dto = {
                    name: name,
                    // value: 金额原值或百分比（如果是百分比则传 0-1 的 Decimal）
                    valueMoney: (valueType === 'num') ? (amountRaw || 0) : 0,
                    valuePercentage: (valueType === 'per') ? (amountRaw ? (new Decimal(amountRaw)).div(100) : 0) : 0,
                    valueType: valueType,
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    base: baseRaw,
                    baseHaveTax: baseHaveTax,
                    refundBefRec: refundBefRaw ? (new Decimal(refundBefRaw)).div(100) : undefined,
                    refundIngRec: refundIngRaw ? (new Decimal(refundIngRaw)).div(100) : undefined,
                    refundAftRec: refundAftRaw ? (new Decimal(refundAftRaw)).div(100) : undefined,
                };
                try {
                    const rowData = new Model_PlanParams_Expense_PerOrder(dto);
                    expenses.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    that.#showToast.warning(`跳过单订单费用行（${name}）：${e.message}`, 5000);
                }
            });
            return expenses;
        },
        getParams_Expense_MNPerOrder(that) {
            let expenses = [];
            that.#elements.expenseMNPerOrderContainer.querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 2) return;
                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';
                const name = text(0);
                if (!name) return; // 跳过空名称的行
                const orderPerRaw = that.#sanitizeNumberString(text(1));
                const amountRaw = that.#sanitizeNumberString(text(2));
                const inputRateRaw = that.#sanitizeNumberString(text(3));
                const typeText = text(4);
                const baseRaw = text(5);
                const baseHaveTaxText = text(6);
                const refundBefPerRaw = that.#sanitizeNumberString(text(7));
                const refundIngPerRaw = that.#sanitizeNumberString(text(8));
                const refundAftPerRaw = that.#sanitizeNumberString(text(9));
                const refundBefRecRaw = that.#sanitizeNumberString(text(10));
                const refundIngRecRaw = that.#sanitizeNumberString(text(11));
                const refundAftRecRaw = that.#sanitizeNumberString(text(12));

                // 解析计费类型：显示文本到内部值 ('num'|'per')
                const valueType = (typeText === '固定金额') ? 'num' : 'per';
                if (valueType === 'per' && (!baseRaw || baseRaw === '-')) {
                    // 百分比支出必须有来源字段，否则计算侧会静默算出 0
                    throw new Error(`「${name}」是百分比支出，但没有选择「来源字段」；请选择来源字段后再保存。`);
                }
                const baseHaveTax = (baseHaveTaxText === '含税');
                // 构建 DTO，按 Model_PlanParams_Expense_MNPerOrder 的字段要求传递
                const dto = {
                    name: name,
                    orderPer: orderPerRaw ? (new Decimal(orderPerRaw)).div(100) : 0,
                    // value: 金额原值或百分比（如果是百分比则传 0-1 的 Decimal）
                    valueMoney: (valueType === 'num') ? (amountRaw || 0) : 0,
                    valuePercentage: (valueType === 'per') ? (amountRaw ? (new Decimal(amountRaw)).div(100) : 0) : 0,
                    valueType: valueType,
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    base: baseRaw,
                    baseHaveTax: baseHaveTax,
                    refundBefPer: refundBefPerRaw ? (new Decimal(refundBefPerRaw)).div(100) : undefined,
                    refundIngPer: refundIngPerRaw ? (new Decimal(refundIngPerRaw)).div(100) : undefined,
                    refundAftPer: refundAftPerRaw ? (new Decimal(refundAftPerRaw)).div(100) : undefined,
                    refundBefRec: refundBefRecRaw ? (new Decimal(refundBefRecRaw)).div(100) : undefined,
                    refundIngRec: refundIngRecRaw ? (new Decimal(refundIngRecRaw)).div(100) : undefined,
                    refundAftRec: refundAftRecRaw ? (new Decimal(refundAftRecRaw)).div(100) : undefined,
                };
                try {
                    const rowData = new Model_PlanParams_Expense_MNPerOrder(dto);
                    expenses.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    that.#showToast.warning(`跳过每万单费用行（${name}）：${e.message}`, 5000);
                }
            });
            return expenses;
        },
        getParams_Expense_Fixed(that) {
            let expenses = [];
            that.#elements.expenseFixedContainer.querySelectorAll('tr').forEach(function (item) {
                const cells = item.querySelectorAll('td');
                // 若行不包含有效单元格则跳过（例如表头或空行）
                if (!cells || cells.length < 2) return;
                const text = (i) => (cells[i] && cells[i].textContent) ? cells[i].textContent.trim() : '';

                const name = text(0);
                if (!name) return; // 跳过空名称的行
                const amountRaw = that.#sanitizeNumberString(text(1));
                const inputRateRaw = that.#sanitizeNumberString(text(2));
                const typeText = text(3);
                const baseRaw = text(4);
                const baseHaveTaxText = text(5);

                // 解析计费类型：显示文本到内部值 ('num'|'per')
                const valueType = (typeText === '固定金额') ? 'num' : 'per';
                if (valueType === 'per' && (!baseRaw || baseRaw === '-')) {
                    // 百分比支出必须有来源字段，否则计算侧会静默算出 0
                    throw new Error(`「${name}」是百分比支出，但没有选择「来源字段」；请选择来源字段后再保存。`);
                }

                // 构建 DTO，按 Model_PlanParams_Expense_Fixed 的字段要求传递
                const dto = {
                    name: name,
                    // value: 金额原值或百分比（如果是百分比则传 0-1 的 Decimal）
                    valueMoney: (valueType === 'num') ? (amountRaw || 0) : 0,
                    valuePercentage: (valueType === 'per') ? (amountRaw ? (new Decimal(amountRaw)).div(100) : 0) : 0,
                    valueType: valueType,
                    inputRate: inputRateRaw ? (new Decimal(inputRateRaw)).div(100) : undefined,
                    base: baseRaw,
                };
                try {
                    const rowData = new Model_PlanParams_Expense_Fixed(dto);
                    expenses.push(rowData);
                } catch (e) {
                    // 若某行数据构建实体失败，则记录提示并跳过该行
                    that.#showToast.warning(`跳过固定费用行（${name}）：${e.message}`, 5000);
                }
            });
            return expenses;
        },
    }

    Goods = {
        editingRow: null,
        goodsCounter: 0,
        addRow: function (that) {
            //获取数据
            let 商品名称 = document.getElementById("goods-name").value;
            if (!商品名称 || 商品名称.trim() === '') { that.#showToast.error("商品名称不能为空"); return; }
            // 原始输入
            const rawNum = document.getElementById("goods-num").value;
            const rawPurchaseAmount = document.getElementById("goods-purchase_amount").value;
            const rawPurchaseQuantity = document.getElementById("goods-purchase_quantity").value;
            const rawCostWithTax = document.getElementById("goods-cost_withtax").value;
            const rawCostNoTax = document.getElementById("goods-cost_notax").value;
            const rawInputRate = document.getElementById("goods-input_rate").value;
            const rawOutputRate = document.getElementById("goods-output_rate").value;
            const rawFairValue = document.getElementById("goods-fair_value").value;
            const rawRefundBef = document.getElementById("goods-refund_bef_rec").value;
            const rawRefundIng = document.getElementById("goods-refund_ing_rec").value;
            const rawRefundAft = document.getElementById("goods-refund_aft_rec").value;

            // 格式化后的展示值
            let 商品数量 = that.numFmt(rawNum);

            let 含税成本 = new Money(rawCostWithTax || 0, 4);
            let 不含税成本 = new Money(rawCostNoTax || 0, 4);
            let 进项税率 = that.pctFmt(rawInputRate);
            let 销项税率 = that.pctFmt((rawOutputRate === undefined || rawOutputRate === null || rawOutputRate === '') ? rawInputRate : rawOutputRate);
            let 公允价值 = new Money(rawFairValue || 0, 4);
            let 售前回收 = that.pctFmt(rawRefundBef);
            let 售中回收 = that.pctFmt(rawRefundIng);
            let 售后回收 = that.pctFmt(rawRefundAft);

            let 采购金额 = new Money(rawPurchaseAmount || 0, 4);
            let 采购数量 = new Integer(rawPurchaseQuantity || 0, 4);
            if (采购金额.greaterThan(Money.ZERO) && 采购数量.greaterThan(Integer.ZERO)) {
                含税成本 = 采购金额.dividedBy(采购数量);
                不含税成本 = 含税成本.dividedBy(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
            } else if (含税成本.greaterThan(Money.ZERO)) {
                不含税成本 = 含税成本.dividedBy(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
            } else {
                含税成本 = 不含税成本.times(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
            }

            if (this.editingRow === null) {
                this.goodsCounter++;
                //构建一行tr
                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${this.goodsCounter}</th>
                newRow.innerHTML =
                    `
                            <td class="u-semibold item-name">${商品名称}</td>
                            <td class="u-text-end">${商品数量}</td>
                            <td class="u-text-end">${含税成本.options.prefix + 含税成本.toLocaleFixed(2)}</td>
                            <td class="u-text-end">${不含税成本.options.prefix + 不含税成本.toLocaleFixed(2)}</td>
                            <td class="u-text-end">${公允价值.options.prefix + 公允价值.toLocaleFixed(2)}</td>
                            <td class="u-text-end">${进项税率}</td>
                            <td class="u-text-end">${销项税率}</td>
                            <td class="u-text-end">${售前回收}</td>
                            <td class="u-text-end">${售中回收}</td>
                            <td class="u-text-end">${售后回收}</td>
                            <td class="u-text-center">
                                <div class="ui-btn-group ui-btn-group-sm">
                                    <button class="ui-btn ui-btn-outline-primary modify">
                                        <i class="bi bi-pencil"></i>
                                    </button>
                                    <button class="ui-btn ui-btn-outline-danger remove">
                                        <i class="bi bi-trash"></i>
                                    </button>
                                </div>
                            </td>
                        `
                const tbody = document.getElementById('goodsContainer');
                newRow.dataset.purchaseAmount = rawPurchaseAmount || 0;
                newRow.dataset.purchaseQuantity = rawPurchaseQuantity || 0;
                newRow.dataset.rowIndex = tbody.querySelectorAll('tr').length;

                //添加事件监听（传入页面管理实例 that）
                newRow.querySelector('.modify').addEventListener('click', (e) => {
                    this.modifyRow(e, that);
                });
                newRow.querySelector('.remove').addEventListener('click', (e) => {
                    this.removeRow(e, that);
                });

                tbody.appendChild(newRow);
            } else {
                const cells = this.editingRow.querySelectorAll('td');
                cells[0].textContent = 商品名称;
                cells[1].textContent = 商品数量;
                cells[2].textContent = 含税成本.options.prefix + 含税成本.toLocaleFixed(2);
                cells[3].textContent = 不含税成本.options.prefix + 不含税成本.toLocaleFixed(2);
                cells[4].textContent = 公允价值.options.prefix + 公允价值.toLocaleFixed(2);
                cells[5].textContent = 进项税率;
                cells[6].textContent = 销项税率;
                cells[7].textContent = 售前回收;
                cells[8].textContent = 售中回收;
                cells[9].textContent = 售后回收;
            }

            //关闭模态窗
            that.#modals["paramsModal_Goods"].hide();
        },
        modifyRow: function (e, that) {
            this.editingRow = e.target.closest('tr');
            const tds = e.target.closest('tr').querySelectorAll('td');;
            document.getElementById("goods-name").value = tds[0].textContent;
            document.getElementById("goods-num").value = tds[1].textContent;
            document.getElementById("goods-purchase_amount").value = this.editingRow.dataset.purchaseAmount || 0;
            document.getElementById("goods-purchase_quantity").value = this.editingRow.dataset.purchaseQuantity || 0;
            document.getElementById("goods-cost_withtax").value = that.#sanitizeNumberString(tds[2].textContent);
            document.getElementById("goods-cost_notax").value = that.#sanitizeNumberString(tds[3].textContent);
            document.getElementById("goods-fair_value").value = that.#sanitizeNumberString(tds[4].textContent);
            document.getElementById("goods-input_rate").value = that.#sanitizeNumberString(tds[5].textContent);
            document.getElementById("goods-output_rate").value = that.#sanitizeNumberString(tds[6].textContent);
            document.getElementById("goods-refund_bef_rec").value = that.#sanitizeNumberString(tds[7].textContent);
            document.getElementById("goods-refund_ing_rec").value = that.#sanitizeNumberString(tds[8].textContent);
            document.getElementById("goods-refund_aft_rec").value = that.#sanitizeNumberString(tds[9].textContent);

            that.#modals["paramsModal_Goods"].show();
        },
        removeRow: function (e, that) {
            const tr = e.target.closest('tr');
            tr.remove();
            this.modifyTrNum(that);
        },
        modifyTrNum: function (that) {
            // 重新计算序号并更新计数器
            const rows = that.#elements.goodsContainer.querySelectorAll('tr');
            rows.forEach(function (row, index) {
                row.dataset.rowIndex = index;
                const rowIndexCell = row.querySelector('th');
                if (rowIndexCell) { rowIndexCell.textContent = index + 1; }
            });
            // 更新总行数
            this.goodsCounter = rows.length;
        },
        loadParams: function (data, owner) {
            // 直接将数组项写入表格，移除全局计数器与复杂处理
            const tbody = owner.#elements.goodsContainer;
            if (!tbody) return;
            tbody.innerHTML = '';

            if (!Array.isArray(data)) return;

            for (const [index, item] of data.entries()) {
                if (!item) continue;

                const name = item.name || '';
                if (!name || String(name).trim() === '') continue;

                // 直接读取属性并格式化
                const quantity = (item.quantity.toLocaleString() ?? 1);
                const purchaseAmount = (item.purchaseAmount.options.prefix + item.purchaseAmount.toLocaleFixed() ?? 0);
                const purchaseQuantity = (item.purchaseQuantity.toLocaleString() + item.purchaseQuantity.options.suffix ?? 0);
                const valueIncTax = (item.valueExcTax.options.prefix + item.valueIncTax.toLocaleFixed() ?? 0);
                const valueExcTax = (item.valueExcTax.options.prefix + item.valueExcTax.toLocaleFixed() ?? 0);
                const fairValue = (item.fairValue.options.prefix + item.fairValue.toLocaleFixed() ?? 0);

                const inputRate = (item.inputRate.toPercentString(2) ?? '');
                const outputRate = (item.outputRate.toPercentString(2) ?? '');
                const refundBefRec = (item.refundBefRec.toPercentString(2) ?? '');
                const refundIngRec = (item.refundIngRec.toPercentString(2) ?? '');
                const refundAftRec = (item.refundAftRec.toPercentString(2) ?? '');

                const newRow = document.createElement('tr');
                // <th scope="row" class="u-text-start">${index + 1}</th>
                newRow.innerHTML = `
                        <td class="u-semibold item-name">${name}</td>
                        <td class="u-text-end">${quantity}</td>
                        <td class="u-text-end">${valueIncTax}</td>
                        <td class="u-text-end">${valueExcTax}</td>
                        <td class="u-text-end">${fairValue}</td>
                        <td class="u-text-end">${inputRate}</td>
                        <td class="u-text-end">${outputRate}</td>
                        <td class="u-text-end">${refundBefRec}</td>
                        <td class="u-text-end">${refundIngRec}</td>
                        <td class="u-text-end">${refundAftRec}</td>
                    <td class="u-text-center">
                        <div class="ui-btn-group ui-btn-group-sm">
                            <button class="ui-btn ui-btn-outline-primary modify"><i class="bi bi-pencil"></i></button>
                            <button class="ui-btn ui-btn-outline-danger remove"><i class="bi bi-trash"></i></button>
                        </div>
                    </td>
                `;

                newRow.querySelector('.modify')?.addEventListener('click', (e) => { this.modifyRow(e, owner); });
                newRow.querySelector('.remove')?.addEventListener('click', (e) => { this.removeRow(e, owner); });

                tbody.appendChild(newRow);
            }

            // 更新 goodsCounter，保证后续 addRow 使用正确的序号
            try {
                this.goodsCounter = tbody.querySelectorAll('tr').length;
            } catch (err) {
                // 保守回退：若查询失败不影响主流程
                this.goodsCounter = data.length || 0;
            }
        },
    }

    Gift = {
        editingRow: null,
        giftCounter: 0,
        addRow: function (that) {
            //获取数据
            let 礼品名称 = document.getElementById("gift-name").value;
            if (!礼品名称 || 礼品名称.trim() === '') { that.#showToast.error("礼品名称不能为空"); return; }
            // 原始输入
            const rawNum = document.getElementById("gift-num").value;
            const rawPurchaseAmount = document.getElementById("gift-purchase_amount").value;
            const rawPurchaseQuantity = document.getElementById("gift-purchase_quantity").value;
            const rawCostWithTax = document.getElementById("gift-cost_withtax").value;
            const rawCostNoTax = document.getElementById("gift-cost_notax").value;
            const rawInputRate = document.getElementById("gift-input_rate").value;
            const rawOutputRate = document.getElementById("gift-output_rate").value;
            const rawFairValue = document.getElementById("gift-fair_value").value;
            const rawRefundBef = document.getElementById("gift-refund_bef_rec").value;
            const rawRefundIng = document.getElementById("gift-refund_ing_rec").value;
            const rawRefundAft = document.getElementById("gift-refund_aft_rec").value;
            const rawSubjectType = document.getElementById("gift-deemedSale").checked ? "视同销售" : "销售费用";

            // 格式化后的展示值
            let 礼品数量 = that.numFmt(rawNum);
            let 含税成本 = new Money(rawCostWithTax || 0, 4);
            let 不含税成本 = new Money(rawCostNoTax || 0, 4);
            let 进项税率 = that.pctFmt(rawInputRate);
            let 销项税率 = that.pctFmt((rawOutputRate === undefined || rawOutputRate === null || rawOutputRate === '') ? rawInputRate : rawOutputRate);
            let 公允价值 = new Money(rawFairValue || 0, 4);
            let 售前回收 = that.pctFmt(rawRefundBef);
            let 售中回收 = that.pctFmt(rawRefundIng);
            let 售后回收 = that.pctFmt(rawRefundAft);
            let 科目类型 = rawSubjectType;

            const subjectColor = 科目类型 === "视同销售" ? 'u-danger' : 'u-success';

            let 采购金额 = new Money(rawPurchaseAmount || 0, 4);
            let 采购数量 = new Integer(rawPurchaseQuantity || 0, 4);
            if (采购金额.greaterThan(Money.ZERO) && 采购数量.greaterThan(Integer.ZERO)) {
                含税成本 = 采购金额.dividedBy(采购数量);
                不含税成本 = 含税成本.dividedBy(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
            } else if (含税成本.greaterThan(Money.ZERO)) {
                不含税成本 = 含税成本.dividedBy(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
            } else {
                含税成本 = 不含税成本.times(new Percentage(销项税率).plus(Percentage.ONE_HUNDRED_PERCENT));
            }

            if (this.editingRow === null) {
                this.giftCounter++;
                //构建一行tr
                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${this.giftCounter}</th>
                newRow.innerHTML =
                    `
                            <td class="u-semibold item-name">${礼品名称}</td>
                            <td class="u-text-end">${礼品数量}</td>
                            <td class="u-text-end">${含税成本.options.prefix + 含税成本.toLocaleFixed(2)}</td>
                            <td class="u-text-end">${不含税成本.options.prefix + 不含税成本.toLocaleFixed(2)}</td>
                            <td class="u-text-end">${公允价值.options.prefix + 公允价值.toLocaleFixed(2)}</td>
                            <td class="u-text-end">${进项税率}</td>
                            <td class="u-text-end">${销项税率}</td>
                            <td class="u-text-end">${售前回收}</td>
                            <td class="u-text-end">${售中回收}</td>
                            <td class="u-text-end">${售后回收}</td>
                            <td class="u-text-end u-semibold ${subjectColor}">${科目类型}</td>
                            <td class="u-text-center">
                                <div class="ui-btn-group ui-btn-group-sm">
                                    <button class="ui-btn ui-btn-outline-primary modify">
                                        <i class="bi bi-pencil"></i>
                                    </button>
                                    <button class="ui-btn ui-btn-outline-danger remove">
                                        <i class="bi bi-trash"></i>
                                    </button>
                                </div>
                            </td>
                        `
                const tbody = document.getElementById('giftContainer');
                newRow.dataset.purchaseAmount = rawPurchaseAmount || 0;
                newRow.dataset.purchaseQuantity = rawPurchaseQuantity || 0;
                newRow.dataset.rowIndex = tbody.querySelectorAll('tr').length;

                //添加事件监听（传入页面管理实例 that）
                newRow.querySelector('.modify').addEventListener('click', (e) => {
                    this.modifyRow(e, that);
                });
                newRow.querySelector('.remove').addEventListener('click', (e) => {
                    this.removeRow(e, that);
                });

                tbody.appendChild(newRow);
            } else {
                const cells = this.editingRow.querySelectorAll('td');
                cells[0].textContent = 礼品名称;
                cells[1].textContent = 礼品数量;
                cells[2].textContent = 含税成本.options.prefix + 含税成本.toLocaleFixed(2);
                cells[3].textContent = 不含税成本.options.prefix + 不含税成本.toLocaleFixed(2);
                cells[4].textContent = 公允价值.options.prefix + 公允价值.toLocaleFixed(2);
                cells[5].textContent = 进项税率;
                cells[6].textContent = 销项税率;
                cells[7].textContent = 售前回收;
                cells[8].textContent = 售中回收;
                cells[9].textContent = 售后回收;
                cells[10].textContent = 科目类型;
                if (科目类型 === "视同销售") {
                    cells[10].classList.remove('u-success');
                    cells[10].classList.add('u-danger');
                } else {
                    cells[10].classList.remove('u-danger');
                    cells[10].classList.add('u-success');
                }
            }

            //关闭模态窗
            that.#modals["paramsModal_Gift"].hide();
        },
        modifyRow: function (e, that) {
            this.editingRow = e.target.closest('tr');
            const tds = e.target.closest('tr').querySelectorAll('td');;
            document.getElementById("gift-name").value = tds[0].textContent;
            document.getElementById("gift-num").value = tds[1].textContent;
            document.getElementById("gift-purchase_amount").value = this.editingRow.dataset.purchaseAmount || 0;
            document.getElementById("gift-purchase_quantity").value = this.editingRow.dataset.purchaseQuantity || 0;
            document.getElementById("gift-cost_withtax").value = that.#sanitizeNumberString(tds[2].textContent);
            document.getElementById("gift-cost_notax").value = that.#sanitizeNumberString(tds[3].textContent);
            document.getElementById("gift-fair_value").value = that.#sanitizeNumberString(tds[4].textContent);
            document.getElementById("gift-input_rate").value = that.#sanitizeNumberString(tds[5].textContent);
            document.getElementById("gift-output_rate").value = that.#sanitizeNumberString(tds[6].textContent);
            document.getElementById("gift-refund_bef_rec").value = that.#sanitizeNumberString(tds[7].textContent);
            document.getElementById("gift-refund_ing_rec").value = that.#sanitizeNumberString(tds[8].textContent);
            document.getElementById("gift-refund_aft_rec").value = that.#sanitizeNumberString(tds[9].textContent);
            document.getElementById("gift-deemedSale").checked = (tds[10].textContent === "视同销售");
            that.#modals["paramsModal_Gift"].show();
        },
        removeRow: function (e, that) {
            const tr = e.target.closest('tr');
            tr.remove();
            this.modifyTrNum(that);
        },
        modifyTrNum: function (that) {
            // 重新计算序号并更新计数器
            const rows = that.#elements.giftContainer.querySelectorAll('tr');
            rows.forEach(function (row, index) {
                row.dataset.rowIndex = index;
                const rowIndexCell = row.querySelector('th');
                if (rowIndexCell) { rowIndexCell.textContent = index + 1; }
            });
            // 更新总行数
            this.giftCounter = rows.length;
        },
        loadParams: function (data, owner) {
            // 直接将数组项写入表格，移除全局计数器与复杂处理
            const tbody = owner.#elements.giftContainer;
            if (!tbody) return;
            tbody.innerHTML = '';
            if (!Array.isArray(data)) return;

            for (const [index, item] of data.entries()) {
                if (!item) continue;
                const name = item.name || '';
                if (!name || String(name).trim() === '') continue;
                // 直接读取属性并格式化
                // 直接读取属性并格式化
                const quantity = (item.quantity.toLocaleString() ?? 1);
                const purchaseAmount = (item.purchaseAmount.options.prefix + item.purchaseAmount.toLocaleFixed() ?? 0);
                const purchaseQuantity = (item.purchaseQuantity.toLocaleString() + item.purchaseQuantity.options.suffix ?? 0);
                const valueIncTax = (item.valueExcTax.options.prefix + item.valueIncTax.toLocaleFixed() ?? 0);
                const valueExcTax = (item.valueExcTax.options.prefix + item.valueExcTax.toLocaleFixed() ?? 0);
                const fairValue = (item.fairValue.options.prefix + item.fairValue.toLocaleFixed() ?? 0);

                const inputRate = (item.inputRate.toPercentString(2) ?? '');
                const outputRate = (item.outputRate.toPercentString(2) ?? '');
                const refundBefRec = (item.refundBefRec.toPercentString(2) ?? '');
                const refundIngRec = (item.refundIngRec.toPercentString(2) ?? '');
                const refundAftRec = (item.refundAftRec.toPercentString(2) ?? '');
                const subjectType = item.subjectType || '销售费用';

                const subjectColor = subjectType === "视同销售" ? 'u-danger' : 'u-success';

                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${index + 1}</th>
                newRow.innerHTML = `
                        <td class="u-semibold item-name">${name}</td>
                        <td class="u-text-end">${quantity}</td>
                        <td class="u-text-end">${valueIncTax}</td>
                        <td class="u-text-end">${valueExcTax}</td>
                        <td class="u-text-end">${fairValue}</td>
                        <td class="u-text-end">${inputRate}</td>
                        <td class="u-text-end">${outputRate}</td>
                        <td class="u-text-end">${refundBefRec}</td>
                        <td class="u-text-end">${refundIngRec}</td>
                        <td class="u-text-end">${refundAftRec}</td>
                        <td class="u-text-end u-semibold ${subjectColor}">${subjectType}</td>
                    <td class="u-text-center">
                        <div class="ui-btn-group ui-btn-group-sm">
                            <button class="ui-btn ui-btn-outline-primary modify"><i class="bi bi-pencil"></i></button>
                            <button class="ui-btn ui-btn-outline-danger remove"><i class="bi bi-trash"></i></button>
                        </div>
                    </td>
                `;
                newRow.querySelector('.modify')?.addEventListener('click', (e) => { this.modifyRow(e, owner); });
                newRow.querySelector('.remove')?.addEventListener('click', (e) => { this.removeRow(e, owner); });
                tbody.appendChild(newRow);
            }
            // 更新 giftCounter，保证后续 addRow 使用正确的序号
            try {
                this.giftCounter = tbody.querySelectorAll('tr').length;
            } catch (err) {
                // 保守回退：若查询失败不影响主流程
                this.giftCounter = data.length || 0;
            }
        },
    }

    Expense_PerOrder = {
        editingRow: null,
        expenseCounter: 0,
        setSelectValue: null,
        initSelectOptions: function (that) {
            const selectElement = document.getElementById("expensePerOrder-base");
            let options = [];
            // 获取商品名称列表：遍历每个 tr，优先取 `td.item-name`（商品名列），
            // 若不存在则尝试第二个单元格（children[1]），最后过滤空值并去重
            const rows = Array.from(that.#elements.goodsContainer.querySelectorAll('tr'));
            // 单次遍历收集并直接添加前缀，避免多次分配临时数组
            const goodsNamesSet = new Set();
            for (const row of rows) {
                const nameCell = row.querySelector('td.item-name') || row.querySelectorAll('td')[0] || row.children[1];
                const txt = nameCell ? String(nameCell.textContent || '').trim() : '';
                if (txt) goodsNamesSet.add('商品：' + txt);
            }
            // options = ["-", "售价", ...goodsNamesSet];
            options = ["-", "售价"]; // 暂时只支持售价
            // 清空现有选项
            selectElement.innerHTML = '';
            // 添加新选项
            options.forEach(optionText => {
                const option = document.createElement('option');
                option.value = optionText;
                option.textContent = optionText;
                selectElement.appendChild(option);
            });
            // 设置默认选中值为 "-"
            selectElement.value = "-";
            // 如果this.setSelectValue不为null，则设置为该值
            if (this.setSelectValue !== null) {
                selectElement.value = this.setSelectValue;
                this.setSelectValue = null; // 重置为null，避免影响下次调用
            }
        },
        addRow: function (that) {
            //获取数据
            let 费用名称 = document.getElementById("expensePerOrder-name").value;
            if (!费用名称 || 费用名称.trim() === '') { that.#showToast.error("费用名称不能为空"); return; }
            // 原始输入
            const rawCost = document.getElementById("expensePerOrder-value").value;
            const rawInputRate = document.getElementById("expensePerOrder-input_rate").value;
            const rawCostType = document.getElementById("expensePerOrder-cost_type_money").checked;
            const rawBase = document.getElementById("expensePerOrder-base").value;
            const rawBaseTax = document.getElementById("expensePerOrder-with_tax").checked;
            const rawRefundBefRec = document.getElementById("expensePerOrder-refund_bef_rec").value;
            const rawRefundIngRec = document.getElementById("expensePerOrder-refund_ing_rec").value;
            const rawRefundAftRec = document.getElementById("expensePerOrder-refund_aft_rec").value;

            // 格式化后的展示值
            let 费用金额 = rawCostType ? that.money(rawCost) : that.pctFmt(rawCost);
            let 进项税率 = that.pctFmt(rawInputRate);
            let 计费类型 = rawCostType ? "num" : "per";
            let 计费基数 = 计费类型 === "num" ? "-" : rawBase; // 固定金额时强制为 "-"
            let 计费基数含税 = 计费类型 === "num" ? false : rawBaseTax ? true : false;
            let 售前回收 = that.pctFmt(rawRefundBefRec);
            let 售中回收 = that.pctFmt(rawRefundIngRec);
            let 售后回收 = that.pctFmt(rawRefundAftRec);

            if (this.editingRow === null) {
                this.expenseCounter++;
                //构建一行tr
                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${this.expenseCounter}</th>
                newRow.innerHTML =
                    `
                            <td class="u-semibold item-name">${费用名称}</td>
                            <td class="u-text-end">${费用金额}</td>
                            <td class="u-text-end">${进项税率}</td>
                            <td class="u-text-end">${计费类型 === "num" ? "固定金额" : "指定比例"}</td>
                            <td class="u-text-end">${计费基数}</td>
                            <td class="u-text-end">${计费类型 === "num" ? "-" : 计费基数含税 ? "含税" : "不含税"}</td>
                            <td class="u-text-end">${售前回收}</td>
                            <td class="u-text-end">${售中回收}</td>
                            <td class="u-text-end">${售后回收}</td>
                            <td class="u-text-center">
                                <div class="ui-btn-group ui-btn-group-sm">
                                    <button class="ui-btn ui-btn-outline-primary modify">
                                        <i class="bi bi-pencil"></i>
                                    </button>
                                    <button class="ui-btn ui-btn-outline-danger remove">
                                        <i class="bi bi-trash"></i>
                                    </button>
                                </div>
                            </td>
                        `
                const tbody = document.getElementById('expensePerOrderContainer');
                //添加事件监听（传入页面管理实例 that）
                newRow.querySelector('.modify').addEventListener('click', (e) => {
                    this.modifyRow(e, that);
                });
                newRow.querySelector('.remove').addEventListener('click', (e) => {
                    this.removeRow(e, that);
                });

                tbody.appendChild(newRow);
            } else {
                const cells = this.editingRow.querySelectorAll('td');
                cells[0].textContent = 费用名称;
                cells[1].textContent = 费用金额;
                cells[2].textContent = 进项税率;
                cells[3].textContent = 计费类型 === "num" ? "固定金额" : "指定比例";
                cells[4].textContent = 计费基数;
                cells[5].textContent = 计费类型 === "num" ? "-" : 计费基数含税 ? "含税" : "不含税";
                cells[6].textContent = 售前回收;
                cells[7].textContent = 售中回收;
                cells[8].textContent = 售后回收;
            }
            //关闭模态窗
            that.#modals["paramsModal_ExpensePerOrder"].hide();
        },
        modifyRow: function (e, that) {
            this.editingRow = e.target.closest('tr');
            const tds = e.target.closest('tr').querySelectorAll('td');
            document.getElementById("expensePerOrder-name").value = tds[0].textContent;
            document.getElementById("expensePerOrder-value").value = that.#sanitizeNumberString(tds[1].textContent);
            document.getElementById("expensePerOrder-input_rate").value = that.#sanitizeNumberString(tds[2].textContent);
            document.getElementById("expensePerOrder-cost_type_money").checked = (tds[3].textContent === "固定金额");
            document.getElementById("expensePerOrder-cost_type_percent").checked = (tds[3].textContent === "指定比例");
            document.getElementById("expensePerOrder-base").value = that.#sanitizeNumberString(tds[4].textContent);
            this.setSelectValue = tds[4].textContent;
            document.getElementById("expensePerOrder-with_tax").checked = (tds[5].textContent === "含税");
            document.getElementById("expensePerOrder-no_tax").checked = (tds[5].textContent === "不含税");
            document.getElementById("expensePerOrder-refund_bef_rec").value = that.#sanitizeNumberString(tds[6].textContent);
            document.getElementById("expensePerOrder-refund_ing_rec").value = that.#sanitizeNumberString(tds[7].textContent);
            document.getElementById("expensePerOrder-refund_aft_rec").value = that.#sanitizeNumberString(tds[8].textContent);
            that.#modals["paramsModal_ExpensePerOrder"].show();
        },
        removeRow: function (e, that) {
            const tr = e.target.closest('tr');
            tr.remove();
            this.modifyTrNum(that);
        },
        modifyTrNum: function (that) {
            // 重新计算序号并更新计数器
            const rows = that.#elements.expensePerOrderContainer.querySelectorAll('tr');
            rows.forEach(function (row, index) {
                row.dataset.rowIndex = index;
                const rowIndexCell = row.querySelector('th');
                if (rowIndexCell) { rowIndexCell.textContent = index + 1; }
            });
            // 更新总行数
            this.expenseCounter = rows.length;
        },
        loadParams: function (data, owner) {
            // 直接将数组项写入表格，移除全局计数器与复杂处理
            const tbody = owner.#elements.expensePerOrderContainer;
            if (!tbody) return;
            tbody.innerHTML = '';
            if (!Array.isArray(data)) return;
            for (const [index, item] of data.entries()) {
                if (!item) continue;
                const name = item.name || '';
                if (!name || String(name).trim() === '') continue;
                // 直接读取属性并格式化
                const value = item.valueType === 'num' ? (item.valueMoney.options.prefix + item.valueMoney.toLocaleFixed() ?? 0) : (item.valuePercentage.toPercentString(2) ?? '');
                const inputRate = (item.inputRate.toPercentString(2) ?? '');
                const valueType = item.valueType || 'num';
                const base = item.base || '-';
                const baseHaveTax = item.baseHaveTax ? true : false;
                const refundBefRec = (item.refundBefRec.toPercentString(2) ?? '');
                const refundIngRec = (item.refundIngRec.toPercentString(2) ?? '');
                const refundAftRec = (item.refundAftRec.toPercentString(2) ?? '');
                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${index + 1}</th>
                newRow.innerHTML = `
                        <td class="u-semibold item-name">${name}</td>
                        <td class="u-text-end">${value}</td>
                        <td class="u-text-end">${inputRate}</td>
                        <td class="u-text-end">${valueType === 'num' ? '固定金额' : '指定比例'}</td>
                        <td class="u-text-end">${base}</td>
                        <td class="u-text-end">${valueType === "num" ? "-" : baseHaveTax ? '含税' : '不含税'}</td>
                        <td class="u-text-end">${refundBefRec}</td>
                        <td class="u-text-end">${refundIngRec}</td>
                        <td class="u-text-end">${refundAftRec}</td>
                    <td class="u-text-center">
                        <div class="ui-btn-group ui-btn-group-sm">
                            <button class="ui-btn ui-btn-outline-primary modify"><i class="bi bi-pencil"></i></button>
                            <button class="ui-btn ui-btn-outline-danger remove"><i class="bi bi-trash"></i></button>
                        </div>
                    </td>
                `;
                newRow.querySelector('.modify')?.addEventListener('click', (e) => { this.modifyRow(e, owner); });
                newRow.querySelector('.remove')?.addEventListener('click', (e) => { this.removeRow(e, owner); });
                tbody.appendChild(newRow);
            }
            // 更新 expenseCounter，保证后续 addRow 使用正确的序号
            try {
                this.expenseCounter = tbody.querySelectorAll('tr').length;
            } catch (err) {
                // 保守回退：若查询失败不影响主流程
                this.expenseCounter = data.length || 0;
            }
        },
    }

    Expense_MNPerOrder = {
        editingRow: null,
        expenseCounter: 0,
        setSelectValue: null,
        initSelectOptions: function (that) {
            const selectElement = document.getElementById("expenseMNPerOrder-base");
            let options = [];
            // 获取商品名称列表：遍历每个 tr，优先取 `td.item-name`（商品名列），
            // 若不存在则尝试第二个单元格（children[1]），最后过滤空值并去重
            const rows = Array.from(that.#elements.goodsContainer.querySelectorAll('tr'));
            // 单次遍历收集并直接添加前缀，避免多次分配临时数组
            const goodsNamesSet = new Set();
            for (const row of rows) {
                const nameCell = row.querySelector('td.item-name') || row.querySelectorAll('td')[0] || row.children[1];
                const txt = nameCell ? String(nameCell.textContent || '').trim() : '';
                if (txt) goodsNamesSet.add('商品：' + txt);
            }
            // options = ["-", "售价", ...goodsNamesSet];
            options = ["-", "售价"];//暂时只支持售价
            // 清空现有选项
            selectElement.innerHTML = '';
            // 添加新选项
            options.forEach(optionText => {
                const option = document.createElement('option');
                option.value = optionText;
                option.textContent = optionText;
                selectElement.appendChild(option);
            });
            // 设置默认选中值为 "-"
            selectElement.value = "-";
            // 如果this.setSelectValue不为null，则设置为该值
            if (this.setSelectValue !== null) {
                selectElement.value = this.setSelectValue;
                this.setSelectValue = null; // 重置为null，避免影响下次调用
            }
        },
        addRow: function (that) {
            //获取数据
            let 费用名称 = document.getElementById("expenseMNPerOrder-name").value;
            if (!费用名称 || 费用名称.trim() === '') { that.#showToast.error("费用名称不能为空"); return; }
            // 原始输入
            const rawOrderPer = document.getElementById("expenseMNPerOrder-order_per").value;
            const rawCost = document.getElementById("expenseMNPerOrder-value").value;
            const rawInputRate = document.getElementById("expenseMNPerOrder-input_rate").value;
            const rawCostType = document.getElementById("expenseMNPerOrder-cost_type_money").checked;

            const rawBase = document.getElementById("expenseMNPerOrder-base").value;
            const rawBaseTax = document.getElementById("expenseMNPerOrder-with_tax").checked;

            const rawRefundBefPer = document.getElementById("expenseMNPerOrder-refund_bef_per").value;
            const rawRefundIngPer = document.getElementById("expenseMNPerOrder-refund_ing_per").value;
            const rawRefundAftPer = document.getElementById("expenseMNPerOrder-refund_aft_per").value;
            const rawRefundBefRec = document.getElementById("expenseMNPerOrder-refund_bef_rec").value;
            const rawRefundIngRec = document.getElementById("expenseMNPerOrder-refund_ing_rec").value;
            const rawRefundAftRec = document.getElementById("expenseMNPerOrder-refund_aft_rec").value;

            // 格式化后的展示值
            let 每单费用比例 = that.pctFmt(rawOrderPer);
            let 费用金额 = rawCostType ? that.money(rawCost) : that.pctFmt(rawCost);
            let 进项税率 = that.pctFmt(rawInputRate);
            let 计费类型 = rawCostType ? "num" : "per";
            let 计费基数 = 计费类型 === "num" ? "-" : rawBase; // 固定金额时强制为 "-"
            let 计费基数含税 = 计费类型 === "num" ? false : rawBaseTax ? true : false;
            let 售前退款 = that.pctFmt(rawRefundBefPer);
            let 售中退款 = that.pctFmt(rawRefundIngPer);
            let 售后退款 = that.pctFmt(rawRefundAftPer);
            let 售前回收 = that.pctFmt(rawRefundBefRec);
            let 售中回收 = that.pctFmt(rawRefundIngRec);
            let 售后回收 = that.pctFmt(rawRefundAftRec);

            if (this.editingRow === null) {
                this.expenseCounter++;
                //构建一行tr
                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${this.expenseCounter}</th>
                newRow.innerHTML =
                    `
                            <td class="u-semibold item-name">${费用名称}</td>
                            <td class="u-text-end">${每单费用比例}</td>
                            <td class="u-text-end">${费用金额}</td>
                            <td class="u-text-end">${进项税率}</td>
                            <td class="u-text-end">${计费类型 === "num" ? "固定金额" : "指定比例"}</td>
                            <td class="u-text-end">${计费基数}</td>
                            <td class="u-text-end">${计费类型 === "num" ? "-" : 计费基数含税 ? "含税" : "不含税"}</td>
                            <td class="u-text-end">${售前退款}</td>
                            <td class="u-text-end">${售中退款}</td>
                            <td class="u-text-end">${售后退款}</td>
                            <td class="u-text-end">${售前回收}</td>
                            <td class="u-text-end">${售中回收}</td>
                            <td class="u-text-end">${售后回收}</td>
                            <td class="u-text-center">
                                <div class="ui-btn-group ui-btn-group-sm">
                                    <button class="ui-btn ui-btn-outline-primary modify">
                                        <i class="bi bi-pencil"></i>
                                    </button>
                                    <button class="ui-btn ui-btn-outline-danger remove">
                                        <i class="bi bi-trash"></i>
                                    </button>
                                </div>
                            </td>
                        `
                const tbody = document.getElementById('expenseMNPerOrderContainer');
                //添加事件监听（传入页面管理实例 that）
                newRow.querySelector('.modify').addEventListener('click', (e) => {
                    this.modifyRow(e, that);
                });
                newRow.querySelector('.remove').addEventListener('click', (e) => {
                    this.removeRow(e, that);
                });

                tbody.appendChild(newRow);
            } else {
                const cells = this.editingRow.querySelectorAll('td');
                cells[0].textContent = 费用名称;
                cells[1].textContent = 每单费用比例;
                cells[2].textContent = 费用金额;
                cells[3].textContent = 进项税率;
                cells[4].textContent = 计费类型 === "num" ? "固定金额" : "指定比例";
                cells[5].textContent = 计费基数;
                cells[6].textContent = 计费基数含税 ? "含税" : "不含税";
                cells[7].textContent = 售前退款;
                cells[8].textContent = 售中退款;
                cells[9].textContent = 售后退款;
                cells[10].textContent = 售前回收;
                cells[11].textContent = 售中回收;
                cells[12].textContent = 售后回收;
            }
            //关闭模态窗
            that.#modals["paramsModal_ExpenseMNPerOrder"].hide();
        },
        modifyRow: function (e, that) {
            this.editingRow = e.target.closest('tr');
            const tds = e.target.closest('tr').querySelectorAll('td');
            document.getElementById("expenseMNPerOrder-name").value = tds[0].textContent;
            document.getElementById("expenseMNPerOrder-order_per").value = that.#sanitizeNumberString(tds[1].textContent);
            document.getElementById("expenseMNPerOrder-value").value = that.#sanitizeNumberString(tds[2].textContent);
            document.getElementById("expenseMNPerOrder-input_rate").value = that.#sanitizeNumberString(tds[3].textContent);
            document.getElementById("expenseMNPerOrder-cost_type_money").checked = (tds[4].textContent === "固定金额");
            document.getElementById("expenseMNPerOrder-cost_type_percent").checked = (tds[4].textContent === "指定比例");
            document.getElementById("expenseMNPerOrder-base").value = that.#sanitizeNumberString(tds[5].textContent);
            this.setSelectValue = tds[5].textContent;
            document.getElementById("expenseMNPerOrder-with_tax").checked = (tds[6].textContent === "含税");
            document.getElementById("expenseMNPerOrder-no_tax").checked = (tds[6].textContent === "不含税");
            document.getElementById("expenseMNPerOrder-refund_bef_per").value = that.#sanitizeNumberString(tds[7].textContent);
            document.getElementById("expenseMNPerOrder-refund_ing_per").value = that.#sanitizeNumberString(tds[8].textContent);
            document.getElementById("expenseMNPerOrder-refund_aft_per").value = that.#sanitizeNumberString(tds[9].textContent);
            document.getElementById("expenseMNPerOrder-refund_bef_rec").value = that.#sanitizeNumberString(tds[10].textContent);
            document.getElementById("expenseMNPerOrder-refund_ing_rec").value = that.#sanitizeNumberString(tds[11].textContent);
            document.getElementById("expenseMNPerOrder-refund_aft_rec").value = that.#sanitizeNumberString(tds[12].textContent);
            that.#modals["paramsModal_ExpenseMNPerOrder"].show();
        },
        removeRow: function (e, that) {
            const tr = e.target.closest('tr');
            tr.remove();
            this.modifyTrNum(that);
        },
        modifyTrNum: function (that) {
            // 重新计算序号并更新计数器
            const rows = that.#elements.expenseMNPerOrderContainer.querySelectorAll('tr');
            rows.forEach(function (row, index) {
                row.dataset.rowIndex = index;
                const rowIndexCell = row.querySelector('th');
                if (rowIndexCell) { rowIndexCell.textContent = index + 1; }
            });
            // 更新总行数
            this.expenseCounter = rows.length;
        },
        loadParams: function (data, owner) {
            // 直接将数组项写入表格，移除全局计数器与复杂处理
            const tbody = owner.#elements.expenseMNPerOrderContainer;
            if (!tbody) return;
            tbody.innerHTML = '';
            if (!Array.isArray(data)) return;
            for (const [index, item] of data.entries()) {
                if (!item) continue;
                const name = item.name || '';
                if (!name || String(name).trim() === '') continue;
                // 直接读取属性并格式化
                const orderPer = (item.orderPer.toPercentString(2) ?? '');
                const value = item.valueType === 'num' ? (item.valueMoney.options.prefix + item.valueMoney.toLocaleFixed() ?? 0) : (item.valuePercentage.toPercentString(2) ?? '');
                const inputRate = (item.inputRate.toPercentString(2) ?? '');
                const valueType = item.valueType || 'num';
                const base = item.base || '-';
                const baseHaveTax = item.baseHaveTax ? true : false;
                const refundBefRec = (item.refundBefRec.toPercentString(2) ?? '');
                const refundIngRec = (item.refundIngRec.toPercentString(2) ?? '');
                const refundAftRec = (item.refundAftRec.toPercentString(2) ?? '');
                const refundBefPer = (item.refundBefPer.toPercentString(2) ?? '');
                const refundIngPer = (item.refundIngPer.toPercentString(2) ?? '');
                const refundAftPer = (item.refundAftPer.toPercentString(2) ?? '');
                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${index + 1}</th>
                newRow.innerHTML = `
                        <td class="u-semibold item-name">${name}</td>
                        <td class="u-text-end">${orderPer}</td>
                        <td class="u-text-end">${value}</td>
                        <td class="u-text-end">${inputRate}</td>
                        <td class="u-text-end">${valueType === 'num' ? '固定金额' : '指定比例'}</td>
                        <td class="u-text-end">${base}</td>
                        <td class="u-text-end">${valueType === "num" ? "-" : baseHaveTax ? '含税' : '不含税'}</td>
                        <td class="u-text-end">${refundBefPer}</td>
                        <td class="u-text-end">${refundIngPer}</td>
                        <td class="u-text-end">${refundAftPer}</td>
                        <td class="u-text-end">${refundBefRec}</td>
                        <td class="u-text-end">${refundIngRec}</td>
                        <td class="u-text-end">${refundAftRec}</td>
                    <td class="u-text-center">
                        <div class="ui-btn-group ui-btn-group-sm">
                            <button class="ui-btn ui-btn-outline-primary modify"><i class="bi bi-pencil"></i></button>
                            <button class="ui-btn ui-btn-outline-danger remove"><i class="bi bi-trash"></i></button>
                        </div>
                    </td>
                `;
                newRow.querySelector('.modify')?.addEventListener('click', (e) => { this.modifyRow(e, owner); });
                newRow.querySelector('.remove')?.addEventListener('click', (e) => { this.removeRow(e, owner); });
                tbody.appendChild(newRow);
            }
            // 更新 expenseCounter，保证后续 addRow 使用正确的序号
            try {
                this.expenseCounter = tbody.querySelectorAll('tr').length;
            } catch (err) {
                // 保守回退：若查询失败不影响主流程
                this.expenseCounter = data.length || 0;
            }
        },
    }

    Expense_Fixed = {
        editingRow: null,
        expenseCounter: 0,
        setSelectValue: null,
        initSelectOptions: function (that) {
            const selectElement = document.getElementById("expenseFixed-base");
            let options = [];
            // options = ["-", "售价", ...goodsNamesSet];
            options = ["-", "付款金额", "销售金额", "收入", "利润"]; // 暂时只支持售价
            // 清空现有选项
            selectElement.innerHTML = '';
            // 添加新选项
            options.forEach(optionText => {
                const option = document.createElement('option');
                option.value = optionText;
                option.textContent = optionText;
                selectElement.appendChild(option);
            });
            // 设置默认选中值为 "-"
            selectElement.value = "-";
            // 如果this.setSelectValue不为null，则设置为该值
            if (this.setSelectValue !== null) {
                selectElement.value = this.setSelectValue;
                this.setSelectValue = null; // 重置为null，避免影响下次调用
            }
        },
        addRow: function (that) {
            //获取数据
            let 费用名称 = document.getElementById("expenseFixed-name").value;
            if (!费用名称 || 费用名称.trim() === '') { that.#showToast.error("费用名称不能为空"); return; }
            // 原始输入
            const rawCost = document.getElementById("expenseFixed-value").value;
            const rawInputRate = document.getElementById("expenseFixed-input_rate").value;
            const rawCostType = document.getElementById("expenseFixed-cost_type_money").checked;
            const rawBase = document.getElementById("expenseFixed-base").value;

            // 格式化后的展示值
            let 费用金额 = rawCostType ? that.money(rawCost) : that.pctFmt(rawCost);
            let 进项税率 = that.pctFmt(rawInputRate);
            let 计费类型 = rawCostType ? "num" : "per";
            let 计费基数 = 计费类型 === "num" ? "-" : rawBase; // 固定金额时强制为 "-"

            if (this.editingRow === null) {
                this.expenseCounter++;
                //构建一行tr
                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${this.expenseCounter}</th>
                newRow.innerHTML =
                    `
                            <td class="u-semibold item-name">${费用名称}</td>
                            <td class="u-text-end">${费用金额}</td>
                            <td class="u-text-end">${进项税率}</td>
                            <td class="u-text-end">${计费类型 === "num" ? "固定金额" : "指定比例"}</td>
                            <td class="u-text-end">${计费基数}</td>
                            <td class="u-text-center">
                                <div class="ui-btn-group ui-btn-group-sm">
                                    <button class="ui-btn ui-btn-outline-primary modify">
                                        <i class="bi bi-pencil"></i>
                                    </button>
                                    <button class="ui-btn ui-btn-outline-danger remove">
                                        <i class="bi bi-trash"></i>
                                    </button>
                                </div>
                            </td>
                        `
                const tbody = document.getElementById('expenseFixedContainer');
                //添加事件监听（传入页面管理实例 that）
                newRow.querySelector('.modify').addEventListener('click', (e) => {
                    this.modifyRow(e, that);
                });
                newRow.querySelector('.remove').addEventListener('click', (e) => {
                    this.removeRow(e, that);
                });

                tbody.appendChild(newRow);
            } else {
                const cells = this.editingRow.querySelectorAll('td');
                cells[0].textContent = 费用名称;
                cells[1].textContent = 费用金额;
                cells[2].textContent = 进项税率;
                cells[3].textContent = 计费类型 === "num" ? "固定金额" : "指定比例";
                cells[4].textContent = 计费基数;
            }
            //关闭模态窗
            that.#modals["paramsModal_ExpenseFixed"].hide();
        },
        modifyRow: function (e, that) {
            this.editingRow = e.target.closest('tr');
            const tds = e.target.closest('tr').querySelectorAll('td');
            document.getElementById("expenseFixed-name").value = tds[0].textContent;
            document.getElementById("expenseFixed-value").value = that.#sanitizeNumberString(tds[1].textContent);
            document.getElementById("expenseFixed-input_rate").value = that.#sanitizeNumberString(tds[2].textContent);
            document.getElementById("expenseFixed-cost_type_money").checked = (tds[3].textContent === "固定金额");
            document.getElementById("expenseFixed-cost_type_percent").checked = (tds[3].textContent === "指定比例");
            document.getElementById("expenseFixed-base").value = that.#sanitizeNumberString(tds[4].textContent);
            this.setSelectValue = tds[4].textContent;
            that.#modals["paramsModal_ExpenseFixed"].show();
        },
        removeRow: function (e, that) {
            const tr = e.target.closest('tr');
            tr.remove();
            this.modifyTrNum(that);
        },
        modifyTrNum: function (that) {
            // 重新计算序号并更新计数器
            const rows = that.#elements.expenseFixedContainer.querySelectorAll('tr');
            rows.forEach(function (row, index) {
                row.dataset.rowIndex = index;
                const rowIndexCell = row.querySelector('th');
                if (rowIndexCell) { rowIndexCell.textContent = index + 1; }
            });
            // 更新总行数
            this.expenseCounter = rows.length;
        },
        loadParams: function (data, owner) {
            // 直接将数组项写入表格，移除全局计数器与复杂处理
            const tbody = owner.#elements.expenseFixedContainer;
            if (!tbody) return;
            tbody.innerHTML = '';
            if (!Array.isArray(data)) return;
            for (const [index, item] of data.entries()) {
                                if (!item) continue;
                const name = item.name || '';
                if (!name || String(name).trim() === '') continue;
                // 直接读取属性并格式化
                const value = item.valueType === 'num' ? (item.valueMoney.options.prefix + item.valueMoney.toLocaleFixed() ?? 0) : (item.valuePercentage.toPercentString(2) ?? '');
                const inputRate = (item.inputRate.toPercentString(2) ?? '');
                const valueType = item.valueType || 'num';
                const base = item.base || '-';
                const newRow = document.createElement('tr');
                //<th scope="row" class="u-text-start">${index + 1}</th>
                newRow.innerHTML = `
                        <td class="u-semibold item-name">${name}</td>
                        <td class="u-text-end">${value}</td>
                        <td class="u-text-end">${inputRate}</td>
                        <td class="u-text-end">${valueType === 'num' ? '固定金额' : '指定比例'}</td>
                        <td class="u-text-end">${base}</td>
                    <td class="u-text-center">
                        <div class="ui-btn-group ui-btn-group-sm">
                            <button class="ui-btn ui-btn-outline-primary modify"><i class="bi bi-pencil"></i></button>
                            <button class="ui-btn ui-btn-outline-danger remove"><i class="bi bi-trash"></i></button>
                        </div>
                    </td>
                `;
                newRow.querySelector('.modify')?.addEventListener('click', (e) => { this.modifyRow(e, owner); });
                newRow.querySelector('.remove')?.addEventListener('click', (e) => { this.removeRow(e, owner); });
                tbody.appendChild(newRow);
            }
            // 更新 expenseCounter，保证后续 addRow 使用正确的序号
            try {
                this.expenseCounter = tbody.querySelectorAll('tr').length;
            } catch (err) {
                // 保守回退：若查询失败不影响主流程
                this.expenseCounter = data.length || 0;
            }
        }
    }

}

// 页面加载完成后初始化工作台
window.addEventListener('DOMContentLoaded', async () => {
    try {
        // 创建并初始化工作台
        const planParams = new PlanParamsManager();
        await planParams.initialize();

        // 将实例暴露到全局，方便调试
        window.planParams = planParams;
    } catch (error) {
        console.error('Failed to initialize planParams:', error);
        alert('方案参数页面初始化失败，请刷新页面重试-2');
    }
});
