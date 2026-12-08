import { Model_PlanParams_Sale } from '../../../domain/plan/Model_PlanParams_Sale.js';
import {
    isNegativeForbiddenField,
    showParamsFatal,
    setExpenseBaseError,
    validateExpenseBaseField,
} from './params-validate.js';
import { planWindowName } from '../../shared/window-name.js';
import { GoodsTable } from './forms/goods.js';
import { GiftTable } from './forms/gift.js';
import { ExpensePerOrderTable } from './forms/expense-per-order.js';
import { ExpenseMnPerOrderTable } from './forms/expense-mn.js';
import { ExpenseFixedTable } from './forms/expense-fixed.js';
import { ParamsCollector } from './forms/params-collector.js';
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
// 格式化层唯一入口：toFixed / toLocaleString / 千分位只在 Format.js 里出现
import * as Format from '../../../infrastructure/utils/Format.js';
import { Repository_Workspace } from '../../../repository/Repository_Workspace.js';
import { Repository_PlanGroup } from '../../../repository/Repository_PlanGroup.js';
import { Repository_PlanMeta } from '../../../repository/Repository_PlanMeta.js';
import { Repository_PlanParams } from '../../../repository/Repository_PlanParams.js';
import Decimal from '../../../infrastructure/decimal.mjs';
import Money from '../../../infrastructure/Money.js';
import Integer from '../../../infrastructure/Integer.js';
import Percentage from '../../../infrastructure/Percentage.js';
import { publish as publishSync } from '../../shared/ecomplan-sync.js';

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
    // 行级非法记录（保存时统一阻断，不静默丢弃）
    #rowErrors = [];
    #rowErrorBlocked = false;
    #deps = null;
    #goods = null;
    #gift = null;
    #expensePerOrder = null;
    #expenseMnPerOrder = null;
    #expenseFixed = null;
    #paramsCollector = null;
    /**
     * 构造函数
     */
    constructor() {
        console.log("%c PlanParamsManager构造函数被调用 ", "color: green; font-weight: bold;", performance.now());

        this.#initializeShowToast();
        this.#deps = this.#createDeps();
        this.#goods = new GoodsTable(this.#deps);
        this.#gift = new GiftTable(this.#deps);
        this.#expensePerOrder = new ExpensePerOrderTable(this.#deps);
        this.#expenseMnPerOrder = new ExpenseMnPerOrderTable(this.#deps);
        this.#expenseFixed = new ExpenseFixedTable(this.#deps);
        this.#paramsCollector = new ParamsCollector(this.#deps);
    }

    /**
     * 表单模块的窄接口：只交能力，不交 #elements / #modals 本尊。
     * @returns {Object}
     */
    #createDeps() {
        return {
            el: (key) => this.#elements[key],
            toast: (type, message) => this.#showToast[type](message),
            modal: (key) => this.#modals[key],
            noteRowError: (table, kind, name, message, item) => this.#noteRowError(table, kind, name, message, item),
            sanitizeNumber: (text) => this.#sanitizeNumberString(text),
            setNumericFieldError: (input, message) => this.#setNumericFieldError(input, message),
            validateRowInputs: (specs) => this.#validateRowInputs(specs),
            money: (v) => this.money(v),
            numFmt: (v) => this.numFmt(v),
            pctFmt: (v) => this.pctFmt(v),
        };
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

    // 私有方法：规范数字字符串（移除 ¥ ￥ % 中英文逗号 空白，支持括号负号）
    // 实际上被大量使用，只是封装在 forms/ 里的方式使用，IDE 可能看不到引用。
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

    // 按 step 判断字段是否整数型（step 为 0/1 视为整数，0<step<1 视为小数）
    #decimalsOfInput(input) {
        const step = Number(input?.step);
        return Number(input?.dataset?.decimals ?? (step > 0 && step < 1 ? 2 : 0));
    }

    // 字段级错误态（框色/底色/文字样式由 CSS [aria-invalid] + .pp-field-error 接管）
    #setNumericFieldError(input, message) {
        if (!input) return;
        const group = input.closest('.ui-form-group, .u-mb-3, .u-mb-2, .field, .form-group') || input.parentElement;
        let errorEl = group ? group.querySelector('[data-numeric-field-error]') : null;
        if (message) {
            input.setAttribute('aria-invalid', 'true');
            const numericErrId = 'err-' + (input.id || 'numeric-field');
            if (!errorEl && group) {
                errorEl = document.createElement('p');
                errorEl.setAttribute('data-numeric-field-error', '');
                errorEl.className = 'pp-field-error';
                errorEl.id = numericErrId;
                errorEl.setAttribute('role', 'alert');
                group.appendChild(errorEl);
            }
            if (errorEl) { errorEl.id = numericErrId; errorEl.textContent = message; }
            input.setAttribute('aria-describedby', numericErrId);
        } else {
            input.removeAttribute('aria-invalid');
            input.removeAttribute('aria-describedby');
            input.style.removeProperty('box-shadow');
            input.style.removeProperty('background');
            if (errorEl) errorEl.remove();
        }
    }

    // 保存前兜底扫描（防自动填充/脚本赋值绕过输入拦截）
    #validateNumericInputsBeforeSave() {
        let firstInvalid = null;
        document.querySelectorAll('input[type="number"]').forEach((input) => {
            if (!input.offsetParent) return;
            if (input.disabled) return;
            const raw = String(input.value ?? '');
            if (raw.includes('-') && isNegativeForbiddenField(input)) {
                this.#setNumericFieldError(input, '该字段不允许负数（当前版本限制）');
                firstInvalid = firstInvalid || input;
                return;
            }
            if (this.#decimalsOfInput(input) === 0 && raw.includes('.')) {
                this.#setNumericFieldError(input, '该字段必须是整数');
                firstInvalid = firstInvalid || input;
            }
        });
        // 必填三项：售价 > 0、单量 > 0、商品至少一条（缺任一项不允许保存）
        const salePriceEl = document.getElementById('sale_price');
        const saleQtyEl = document.getElementById('sale_Number');
        const salePrice = Number(salePriceEl?.value ?? NaN);
        const saleQty = Number(saleQtyEl?.value ?? NaN);
        if (!Number.isFinite(salePrice) || salePrice <= 0) {
            if (salePriceEl) this.#setNumericFieldError(salePriceEl, '售价必须大于 0');
            firstInvalid = firstInvalid || salePriceEl;
        }
        if (!Number.isFinite(saleQty) || saleQty <= 0) {
            if (saleQtyEl) this.#setNumericFieldError(saleQtyEl, '单量必须大于 0');
            firstInvalid = firstInvalid || saleQtyEl;
        }
        const goodsRows = [...(document.getElementById('goodsContainer')?.querySelectorAll('tr') || [])]
            .filter((row) => {
                const cells = row.querySelectorAll('td');
                return cells.length >= 4 && (cells[0].textContent || '').trim() !== '';
            });
        if (!goodsRows.length) {
            this.#showToast?.error?.('至少需要一条商品信息：请先在「商品成本」里添加商品，否则无法保存', 5000);
            document.getElementById('goodsContainer')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (!firstInvalid) {
                this.#showToast?.error?.('有必填项没填：售价、单量、商品信息', 4000);
                return false;
            }
        }

        // 推广：没填名称 = 没有推广，ROI 可为空；填了名称则 ROI 必须大于 0
        const adNameEl = document.getElementById('advertising_name');
        const adRoiEl = document.getElementById('advertising_roi');
        if (adNameEl && adRoiEl) {
            const hasAdName = String(adNameEl.value ?? '').trim() !== '';
            if (hasAdName) {
                const roi = Number(adRoiEl.value);
                if (!Number.isFinite(roi) || roi <= 0) {
                    this.#setNumericFieldError(adRoiEl, '填写了推广名称时，ROI 必须大于 0');
                    firstInvalid = firstInvalid || adRoiEl;
                }
            } else if (adRoiEl.value !== '') {
                adRoiEl.value = '';
            }
        }

        if (firstInvalid) {
            this.#showToast?.error?.('有字段填写不合法，请按红色提示修改后再保存', 4000);
            firstInvalid.focus();
            return false;
        }
        return true;
    }

    /**
     * 推广区块联动：没有推广名称 = 没有推广。
     * ROI（以及税率/回收率）一律清空并禁用，保存时推广参数存 null，
     * 避免"名称空着但 ROI 还留着值"的半套配置。
     */
    #syncAdvertisingSection() {
        const nameEl = document.getElementById('advertising_name');
        if (!nameEl) return;
        const hasAd = String(nameEl.value ?? '').trim() !== '';
        const roiEl = document.getElementById('advertising_roi');
        const relatedIds = ['advertising_rate', 'advertising_refund_bef_rec', 'advertising_refund_ing_rec', 'advertising_refund_aft_rec'];
        if (roiEl) {
            if (!hasAd) roiEl.value = '';
            roiEl.disabled = !hasAd;
            roiEl.placeholder = hasAd ? '请输入 ROI（大于 0）' : '未填写推广名称，无需 ROI';
        }
        relatedIds.forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.disabled = !hasAd;
        });
        const section = nameEl.closest('.ui-form-group, .pp-form-section, section, .u-mb-3') || nameEl.parentElement;
        section?.classList.toggle('pp-advertising-off', !hasAd);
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
            if (!input) return;
            const raw = String(input.value ?? "");
            // 负数：仅黑名单字段拒收；白名单字段保留负号（用户意图）
            if (raw.includes("-") && isNegativeForbiddenField(input)) {
                input.value = input.dataset.ppPrev ?? "";
                this.#setNumericFieldError(input, "该字段不允许负数（当前版本限制）");
                return;
            }
            if (raw.includes("-") && !isNegativeForbiddenField(input)) {
                this.#setNumericFieldError(input, "");
                const cleanedNeg = "-" + raw.replace(/[^\d.]/g, "");
                if (cleanedNeg !== input.value) input.value = cleanedNeg;
                input.dataset.ppPrev = input.value;
                return;
            }
            const decimals = decimalsOf(input);
            // 整数型字段：含小数点直接拒收（不去点、不四舍五入）
            if (decimals === 0 && raw.includes(".")) {
                input.value = input.dataset.ppPrev ?? "";
                this.#setNumericFieldError(input, "该字段必须是整数");
                return;
            }
            this.#setNumericFieldError(input, "");
            if (raw === "") return;
            let value = raw.replace(/[^\d.]/g, "");
            if (decimals === 0) {
                value = value.replace(/\./g, "");
            } else {
                const parts = value.split(".");
                value = parts[0] + (parts.length > 1 ? "." + parts.slice(1).join("").slice(0, decimals) : "");
            }
            if (value !== input.value) input.value = value;
            input.dataset.ppPrev = input.value;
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

        // 记录焦点进入时的值：非法输入被拒时回滚到这里

        document.addEventListener("focusin", (event) => {
            const input = event.target;
            if (input?.matches?.('input[type="number"]')) input.dataset.ppPrev = input.value;
        }, true);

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
            if (["e", "E", "+"].includes(event.key) || (event.key === "-" && isNegativeForbiddenField(input))) { event.preventDefault(); return; }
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

                    this.#goods.reset();
                    this.#gift.reset();
                    this.#expensePerOrder.reset();
                    this.#expenseMnPerOrder.reset();
                    this.#expenseFixed.reset();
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

                // 每单支出弹窗打开时重建来源字段选项
                    if (id === 'paramsModal_ExpensePerOrder') {
                        this.#expensePerOrder.initSelectOptions();
                    }

                // 部分订单支出弹窗打开时重建来源字段选项
                    if (id === 'paramsModal_ExpenseMNPerOrder') {
                        this.#expenseMnPerOrder.initSelectOptions();
                    }

                    if (id === 'paramsModal_ExpenseFixed') {
                        this.#expenseFixed.initSelectOptions();
                    }
                });
            }
        }
    }
    /**
     * 设置事件监听
     */
    #initializeEventListeners() {
        // 推广名称变化时同步推广区块（清空/禁用 ROI 等）
        document.getElementById('advertising_name')?.addEventListener('input', () => this.#syncAdvertisingSection());
        document.getElementById('advertising_name')?.addEventListener('change', () => this.#syncAdvertisingSection());
        // 用户改「类型/来源字段」时清掉上一次的字段级错误
        document.addEventListener("change", (event) => {
            const target = event.target;
            if (!(target instanceof HTMLElement) || !target.id) return;
            const baseId = target.id.endsWith("-base")
                ? target.id
                : target.id.replace(/-cost_type_(money|percent)$/, "-base");
            if (baseId === target.id && !target.id.endsWith("-base")) return;
            const baseEl = document.getElementById(baseId);
            if (baseEl) setExpenseBaseError(baseEl, "");
        });
        // 使用Map和forEach优化事件监听设置
        const clickListeners = new Map([
            ['savePlanParams', () => this.#saveParamsData()],
            ['goReport', () => this.#goReport()],

            ['addGoodsBtn', () => this.#goods.addRow()],
            ['addGiftBtn', () => this.#gift.addRow()],
            ['addexpensePerOrderBtn', () => this.#expensePerOrder.addRow()],
            ['addexpenseMNPerOrderBtn', () => this.#expenseMnPerOrder.addRow()],
            ['addexpenseFixedBtn', () => this.#expenseFixed.addRow()],


        ]);

        for (const [elementKey, handler] of clickListeners) {
            this.#elements[elementKey]?.addEventListener('click', handler);
        }
    }
    async #goReport() {
        // 保存后需等待落库完成再打开报告页，避免报告读到旧参数
        const saved = await this.#saveParamsData({ silent: true });
        if (!saved) {
            this.#showToast.error('参数未保存成功，未打开报告页', 4000);
            return;
        }
        const urlParams = new URLSearchParams(window.location.search);
        const workspaceId = urlParams.get('workspaceId');
        const groupId = urlParams.get('groupId');
        const planId = urlParams.get('planId');
        // _r 为缓存破坏参数：同名窗口已在显示报告页时，换 URL 才会让它重新加载并读到刚保存的参数；
        // 报告页只读取 workspaceId/groupId/planId，多余参数会被忽略。
        const reportUrl = `/page/planReport/planReport.html?workspaceId=${encodeURIComponent(workspaceId)}&groupId=${encodeURIComponent(groupId)}&planId=${encodeURIComponent(planId)}&_r=${Date.now()}`;
        const win = window.open(reportUrl, planWindowName('report', planId));
        win?.focus?.();
    }

    // 格式化统一走 infrastructure/utils/Format.js（toFixed/千分位只在那里出现）
    // nil 文案沿袭旧行为：金额 0.00、百分数 0.00%、整数 0
    money(v) {
        return Format.fmtYuan(v, { digits: 2, nil: '0.00' });
    }

    numFmt(v) {
        return Format.fmtCount(v, { group: false, nil: '0' });
    }

    pctFmt(v) {
        return Format.fmtPercentNumber(v, { digits: 2, nil: '0.00%' });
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
                            // 标签页标题与报告页保持一致：<方案名> - 方案参数
                            document.title = `${this.#planMeta.name} - 方案参数`;
                            const crumbs = document.getElementById('pp-crumbs');
                            if (crumbs) {
                                crumbs.textContent = `${this.#workspace.name} / ${this.#planGroup.name} / ${this.#planMeta.name}`;
                            }
                            // 顶栏：注入当前空间名与带三参数的「报告」链接
                            const spaceNameEl = document.getElementById('current-workspace-name');
                            if (spaceNameEl) spaceNameEl.textContent = this.#workspace.name;
                            const reportLink = document.getElementById('t74-report-link');
                            if (reportLink) {
                                reportLink.setAttribute('href', `/page/planReport/planReport.html?workspaceId=${this.#workspace.id}&groupId=${this.#planGroup.id}&planId=${this.#planMeta.id}`);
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
        // A5：不再用墓碑页覆盖整页，改成保留顶栏的内联错误条
        showParamsFatal('params-not-found');
    }
    #showFatalState(code) {
        showParamsFatal(code);
    }

    async #saveParamsData(options = {}) {
        const silent = options.silent === true;
        // 页面层预检（镜像 domain）——失败不发保存请求
        if (!this.#validateNumericInputsBeforeSave()) return false;
        this.#clearRowErrorMarks();
        try {
            let paramsData;
            try {
                paramsData = this.#getParams(true);
            } catch (error) {
                this.#showToast.error(`保存参数失败：${error.message}`, 5000);
                return false;
            }
            if (this.#rowErrors.length) {
                this.#blockSaveOnRowErrors();
                return false;
            }
            console.log("收集的参数", paramsData);

            try {
                await this.#repositoryPlanParams.savePlanParams(paramsData);
                // 「保存并查看」会立刻跳转，成功提示只会闪一下，因此静默；单独保存照常提示
                if (!silent) this.#showToast.success('方案参数保存成功！', 3000);
                // 推广名称为空 = 没有推广：清空输入即可，不再弹提示
                try {
                    const adNameInput = document.getElementById('advertising_name');
                    if (adNameInput && adNameInput.value.trim() === '') adNameInput.value = '';
                } catch (e) { }
                await this.#updatePlanSummary(paramsData);
                this.#lastSavedAt = new Date();
                this.#isDirty = false;
                this.#rowErrorBlocked = false;
                this.#hidePreviewStale();
                this.#updateSaveStatus();
                this.#schedulePreview(0);
                try { window.ecomplanDebug?.publish({ data: paramsData.toSerializable() }); } catch (e) { }
                // 通知已打开的报告页「参数已更新」（只提示、不触发自动刷新）；手动保存与保存并查看都走这里
                try {
                    const syncQuery = new URLSearchParams(window.location.search);
                    publishSync({
                        type: 'planParamsSaved',
                        workspaceId: syncQuery.get('workspaceId'),
                        groupId: syncQuery.get('groupId'),
                        planId: syncQuery.get('planId'),
                        at: Date.now(),
                    });
                } catch (e) { }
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
    // 空态只保留左标题+说明；新增入口统一放在分区标题右上角，空态里不再重复给按钮
    #ensureTableEmptyStates() {
        const tables = [
            [this.#elements.goodsContainer, {
                title: '还没有商品',
                desc: '商品成本是总成本的主要部分，先添加商品并填写成本。',
                action: '+ 新增商品',
                modal: '#paramsModal_Goods',
            }],
            [this.#elements.giftContainer, {
                title: '还没有赠品',
                desc: '没有赠品时赠品成本为 0，这一块不用填。',
                action: '+ 新增赠品',
                modal: '#paramsModal_Gift',
            }],
            [this.#elements.expensePerOrderContainer, {
                title: '还没有每单支出',
                desc: '按订单量分摊的费用（如快递费），不填则不计入总成本。',
                action: '+ 新增支出',
                modal: '#paramsModal_ExpensePerOrder',
            }],
            [this.#elements.expenseMNPerOrderContainer, {
                title: '还没有部分订单支出',
                desc: '只有部分订单产生的费用（如活动费）才需要填，不填则不计入。',
                action: '+ 新增支出',
                modal: '#paramsModal_ExpenseMNPerOrder',
            }],
            [this.#elements.expenseFixedContainer, {
                title: '还没有固定支出',
                desc: '与订单量无关的固定费用（如仓储月租），不填则不计入。',
                action: '+ 新增固定支出',
                modal: '#paramsModal_ExpenseFixed',
            }],
        ];
        tables.forEach(([tbody, cfg]) => {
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
                    td.innerHTML = `
                        <div class="rp-table-empty">
                            <div>
                                <p class="t">${cfg.title}</p>
                                <p class="d">${cfg.desc}</p>
                            </div>
                        </div>`;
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

    // 记录一行非法数据（不在此弹 toast，避免预览+保存各弹一次）
    #noteRowError(tableLabel, kind, name, message, tr) {
        const tbody = tr?.parentElement;
        const rowIndex = tbody ? [...tbody.querySelectorAll('tr')].indexOf(tr) + 1 : 0;
        this.#rowErrors.push({ tableLabel, kind, name, message, tr, rowIndex });
    }

    // 清掉上一次的行级标红
    #clearRowErrorMarks() {
        this.#rowErrorBlocked = false;
        this.#hidePreviewStale();
        document.querySelectorAll('tr.row-invalid').forEach((tr) => {
            tr.classList.remove('row-invalid');
            tr.style.removeProperty('background');
            tr.style.removeProperty('box-shadow');
            tr.removeAttribute('title');
            tr.removeAttribute('aria-invalid');
            tr.removeAttribute('aria-describedby');
        });
        document.querySelectorAll('[data-row-error-summary]').forEach((el) => el.remove());
    }

    // 有非法行 → 阻断保存并指出第几行哪一列（不再显示"方案已保存"）
    #blockSaveOnRowErrors() {
        this.#rowErrorBlocked = true;
        const errors = this.#rowErrors.slice();
        const n = errors.length;
        errors.forEach((item) => {
            if (!item.tr) return;
            item.tr.classList.add('row-invalid');
            item.tr.title = `${item.tableLabel} 第 ${item.rowIndex} 行「${item.name}」：${item.message}`;
            item.tr.setAttribute('aria-invalid', 'true');
            item.tr.setAttribute('aria-describedby', 'row-error-summary');
        });
        // 汇总说明：给读屏一个可关联的错误描述节点（role=alert）
        let summaryEl = document.getElementById('row-error-summary');
        if (!summaryEl) {
            summaryEl = document.createElement('p');
            summaryEl.id = 'row-error-summary';
            summaryEl.setAttribute('data-row-error-summary', '');
            summaryEl.setAttribute('role', 'alert');
            summaryEl.className = 'pp-field-error';
            const hostTable = this.#rowErrors[0]?.tr?.closest('table');
            if (hostTable?.parentElement) hostTable.parentElement.insertBefore(summaryEl, hostTable);
            else document.querySelector('.pp-layout')?.prepend(summaryEl);
        }
        summaryEl.textContent = `有 ${n} 行数据不合法，未保存`;
        const first = errors[0];
        first?.tr?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const statusEl = document.getElementById('pp-summary-status');
        if (statusEl) {
            statusEl.classList.remove('is-saved', 'is-unsaved');
            statusEl.classList.add('is-dirty');
            statusEl.style.color = '#D5334E';
            statusEl.textContent = `有 ${n} 行数据不合法，未保存`;
        }
        const detail = first ? `${first.tableLabel} 第 ${first.rowIndex} 行「${first.name}」：${first.message}` : '';
        this.#showToast.error(`有 ${n} 行数据不合法，未保存。${detail}`, 6000);
        this.#showPreviewStale();
    }

    // 保存被拦时在预览区提示：含未保存的非法行（不改数字语义）
    #showPreviewStale() {
        const card = document.querySelector('.pp-side-card');
        if (!card) return;
        card.classList.add('is-preview-stale');
        let note = document.getElementById('pp-preview-stale');
        if (!note) {
            note = document.createElement('p');
            note.id = 'pp-preview-stale';
            note.className = 'pp-preview-stale';
            note.setAttribute('role', 'status');
            card.insertBefore(note, card.firstChild);
        }
        note.textContent = '预览含未保存的非法行';
    }

    #hidePreviewStale() {
        document.querySelector('.pp-side-card')?.classList.remove('is-preview-stale');
        document.getElementById('pp-preview-stale')?.remove();
    }

    // 入表前的行级校验（镜像 domain：整数≥min、比例 0–100）
    #validateRowInputs(specs) {
        for (const spec of specs) {
            const el = document.getElementById(spec.id);
            if (!el) continue;
            const raw = String(el.value ?? '').trim();
            let message = '';
            if (raw === '') {
                // 退款率/回收率不是必填：空 = 沿用现有解析（0 或默认），不标红、不拦
                if (spec.optional) {
                    this.#setNumericFieldError(el, '');
                    continue;
                }
                message = spec.emptyMessage || '该字段必填';
            } else {
                const num = Number(raw);
                if (spec.integer) {
                    if (!Number.isInteger(num) || num < (spec.min ?? 1)) message = spec.message || '必须是整数';
                } else if (Number.isNaN(num) || (!spec.allowNegative && num < (spec.min ?? 0)) || num > (spec.max ?? 100)) {
                    message = spec.message || (spec.allowNegative ? `不能超过 ${spec.max ?? 100}` : `必须在 ${spec.min ?? 0}–${spec.max ?? 100} 之间`);
                }
            }
            if (message) {
                this.#setNumericFieldError(el, message);
                el.focus();
                return false;
            }
            this.#setNumericFieldError(el, '');
        }
        return true;
    }
    // 保存状态：方案未修改 / 方案已保存 / 方案有修改
    #updateSaveStatus() {
        const el = document.getElementById("pp-summary-status");
        if (!el) return;
        el.setAttribute("role", "status");
        el.setAttribute("aria-live", "polite");
        el.style.color = "";
        if (this.#rowErrorBlocked) {
            el.classList.remove('is-saved', 'is-unsaved', 'is-dirty');
            el.style.color = '#D5334E';
            el.textContent = `有 ${this.#rowErrors.length || '若干'} 行数据不合法，未保存`;
            return;
        }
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
        // 格式化统一走 Format.js：金额压缩规则（万/亿）只在那里实现一次
        const compactMoney = (value) => Format.fmtMoneyCompact(value, { trimZeros: false, nil: "—" });
        const pct = (value) => Format.fmtPercent(value, { digits: 2, nil: "—" });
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
        this.#rowErrors = [];
        try {
            const entity = new Entity_PlanParams({ id: this.#planMeta.id || crypto.randomUUID() });
            entity.modelPlanParamsSale = this.#paramsCollector.getParams_Sale();
            entity.modelPlanParamsRefund = this.#paramsCollector.getParams_Refund();
            entity.modelPlanParamsAdvertising = this.#paramsCollector.getParams_Advertising();

            entity.modelPlanParamsGoods = this.#paramsCollector.getParams_Goods();
            entity.modelPlanParamsGift = this.#paramsCollector.getParams_Gift();
            entity.modelPlanParamsExpensePerOrder = this.#paramsCollector.getParams_Expense_PerOrder();
            entity.modelPlanParamsExpenseMNPerOrder = this.#paramsCollector.getParams_Expense_MNPerOrder();
            entity.modelPlanParamsExpenseFixed = this.#paramsCollector.getParams_Expense_Fixed();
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
        this.#syncAdvertisingSection();

        // 填充物资参数（传入当前实例作为 owner，以便 loadParams 能使用类方法）
        this.#goods.loadParams(planParams.modelPlanParamsGoods || []);
        this.#gift.loadParams(planParams.modelPlanParamsGift || []);
        this.#expensePerOrder.loadParams(planParams.modelPlanParamsExpensePerOrder || []);
        this.#expenseMnPerOrder.loadParams(planParams.modelPlanParamsExpenseMNPerOrder || []);
        this.#expenseFixed.loadParams(planParams.modelPlanParamsExpenseFixed || []);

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
        showParamsFatal('init-failed');
    }
});
