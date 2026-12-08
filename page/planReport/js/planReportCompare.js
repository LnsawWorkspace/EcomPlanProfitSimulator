/**
 * 方案对比页：工作台勾选 2~N 个方案后打开，逐行横向比较。
 * 版式参考 3C 参数对比：左列指标固定、列头吸顶、按区块分组、行内标相对基准列的差额。
 *
 * 列顺序：基准列 → 利润最高 → 利润最低 → 其余（按利润从高到低）。
 * 基准可在页面上切换（下拉框，或点列头）。
 */

import { Repository_Workspace } from '../../../repository/Repository_Workspace.js';
import { Repository_PlanGroup } from '../../../repository/Repository_PlanGroup.js';
import { Repository_PlanMeta } from '../../../repository/Repository_PlanMeta.js';
import { Repository_PlanParams } from '../../../repository/Repository_PlanParams.js';
import { SimulationCore } from '../../../service/SimulationCore.js';
import * as Format from '../../../infrastructure/utils/Format.js';
import { calcVat, calcIncomeTax } from './report/tax.js';

const $ = (id) => document.getElementById(id);

/** Money / Decimal / number 统一转 number */
function num(value) {
    if (value === null || value === undefined) return 0;
    if (typeof value === 'number') return value;
    if (typeof value.toNumber === 'function') return value.toNumber();
    const n = Number(value);
    return Number.isNaN(n) ? 0 : n;
}

const money = (v) => Format.fmtMoney(v, { digits: 2, nil: '0.00' });
const percent = (v) => Format.fmtPercent(v, { digits: 2, nil: '0.00%' });
const count = (v) => Format.fmtCount(v, { nil: '0' });

/** 必填三项：售价 > 0、单量 > 0、商品至少一条 */
function isParamsComplete(planParams) {
    const sale = planParams?.modelPlanParamsSale;
    const price = Number(sale?.salePrice?.toNumber?.() ?? NaN);
    const qty = Number(sale?.payOrderQuantity?.toNumber?.() ?? NaN);
    if (!Number.isFinite(price) || price <= 0) return false;
    if (!Number.isFinite(qty) || qty <= 0) return false;
    const goods = planParams?.modelPlanParamsGoods || [];
    return Array.isArray(goods) && goods.length > 0;
}

/** 单个方案要参与对比的全部数值 */
function buildMetrics(report, params) {
    const sales = report.modelReportSalesRevenue;
    const goods = report.modelReportGoodsCost;
    const gift = report.modelReportGiftCost;
    const perOrder = report.modelreportEnpensePerOrder;
    const mnPerOrder = report.modelreportEnpenseMNPerOrder;
    const fixed = report.modelReportEnpenseFixed;
    const advertising = report.modelReportAdvertising;
    const ext = report.modelReportExt;

    const vat = calcVat(report, params.modelPlanParamsAdvertising?.inputRate);
    const cit = calcIncomeTax(report);

    const revenue = num(sales.收入_退款后);
    const validCount = num(sales.订单数量_退款后);
    const adCost = num(advertising.广告费用_有效成本);
    const profit = num(ext.利润);
    const totalCost = num(ext.总成本);

    return {
        salePrice: num(params.modelPlanParamsSale.salePrice),
        orderTarget: num(params.modelPlanParamsSale.payOrderQuantity),
        orderCount: num(sales.订单数量_退款前),
        validCount,
        refundRate: num(sales.GMV_退款前) ? (1 - num(sales.销售金额_退款后) / num(sales.GMV_退款前)) : 0,
        gmv: num(sales.GMV_退款前),
        saleAmount: num(sales.销售金额_退款后),
        revenue,
        revenuePerOrder: validCount ? revenue / validCount : 0,
        totalCost,
        goodsCost: num(goods.商品成本_有效成本),
        giftCost: num(gift.赠品成本_有效成本),
        adCost,
        perOrderCost: num(perOrder.费用成本_有效成本),
        mnPerOrderCost: num(mnPerOrder.费用成本_有效成本),
        fixedCost: num(fixed.费用成本),
        adRatio: revenue ? adCost / revenue : 0,
        adReturnRate: adCost ? profit / adCost : null,
        vatOutput: num(vat.output),
        vatInput: num(vat.input),
        vatDeemed: num(vat.deemed),
        vatPayable: num(vat.payable),
        adAdjust15: num(cit.adjustment15),
        taxable15: num(cit.taxable15),
        cit15: num(cit.tax15),
        adAdjust30: num(cit.adjustment30),
        taxable30: num(cit.taxable30),
        cit30: num(cit.tax30),
        profit,
        profitRate: revenue ? profit / revenue : 0,
        costProfitRate: totalCost ? profit / totalCost : 0,
        profitAfterTax15: profit - num(cit.tax15),
        profitAfterTax30: profit - num(cit.tax30),
    };
}

/** 行定义：better=high 越高越好，low 越低越好，null 只展示不评比 */
const ROWS = [
    { section: '结果' },
    { key: 'profit', label: '利润', type: 'money', better: 'high' },
    { key: 'profitRate', label: '利润率', type: 'percent', better: 'high' },
    { key: 'costProfitRate', label: '成本利润率', type: 'percent', better: 'high' },
    { key: 'profitAfterTax15', label: '税后利润（15% 口径）', type: 'money', better: 'high' },

    { section: '售价与单量' },
    { key: 'salePrice', label: '售价', type: 'money', better: null },
    { key: 'orderTarget', label: '目标单量', type: 'count', better: null },
    { key: 'orderCount', label: '付款单量', type: 'count', better: null },
    { key: 'validCount', label: '有效单量', type: 'count', better: null },
    { key: 'refundRate', label: '退款率', type: 'percent', better: 'low' },

    { section: '收入' },
    { key: 'gmv', label: '付款金额（GMV）', type: 'money', better: 'high' },
    { key: 'saleAmount', label: '销售额（含税）', type: 'money', better: 'high' },
    { key: 'revenue', label: '收入（不含税）', type: 'money', better: 'high' },
    { key: 'revenuePerOrder', label: '单均收入', type: 'money', better: 'high' },

    { section: '成本与效率' },
    { key: 'totalCost', label: '总成本', type: 'money', better: 'low' },
    { key: 'goodsCost', label: '商品成本', type: 'money', better: 'low' },
    { key: 'giftCost', label: '赠品成本', type: 'money', better: 'low' },
    { key: 'adCost', label: '广告费', type: 'money', better: 'low' },
    { key: 'perOrderCost', label: '每单支出', type: 'money', better: 'low' },
    { key: 'mnPerOrderCost', label: '比例支出', type: 'money', better: 'low' },
    { key: 'fixedCost', label: '固定支出', type: 'money', better: 'low' },
    { key: 'adRatio', label: '广告费占收入', type: 'percent', better: 'low' },
    { key: 'adReturnRate', label: '推广回报率', type: 'percent', better: 'high' },

    { section: '增值税', tax: true },
    { key: 'vatOutput', label: '销项税', type: 'money', better: null },
    { key: 'vatInput', label: '进项税', type: 'money', better: null },
    { key: 'vatDeemed', label: '视同销售补税', type: 'money', better: 'low' },
    { key: 'vatPayable', label: '应纳增值税', type: 'money', better: 'low' },

    { section: '所得税', tax: true },
    { key: 'adAdjust15', label: '广告调增（15% 口径）', type: 'money', better: 'low' },
    { key: 'taxable15', label: '应纳税所得额（15% 口径）', type: 'money', better: null },
    { key: 'cit15', label: '所得税（15% 口径）', type: 'money', better: 'low' },
    { key: 'adAdjust30', label: '广告调增（30% 口径）', type: 'money', better: 'low' },
    { key: 'taxable30', label: '应纳税所得额（30% 口径）', type: 'money', better: null },
    { key: 'cit30', label: '所得税（30% 口径）', type: 'money', better: 'low' },
];

/** 页面状态 */
const state = {
    plans: [],
    workspace: null,
    baselineId: null,
    skipped: 0,
};

function formatValue(type, value) {
    if (value === null || value === undefined) return '--';
    if (type === 'percent') return percent(value);
    if (type === 'count') return count(value);
    return '¥' + money(value);
}

/** 差额：金额不带货币符号，比率用 pp，单量用整数 */
function formatDelta(type, delta) {
    if (Math.abs(delta) < 5e-7) return type === 'percent' ? '±0.00pp' : (type === 'count' ? '±0' : '±0.00');
    const sign = delta > 0 ? '+' : '−';
    const abs = Math.abs(delta);
    if (type === 'percent') return sign + (abs * 100).toFixed(2) + 'pp';
    if (type === 'count') return sign + count(abs);
    return sign + money(abs);
}

/**
 * 列顺序：基准 → 利润最高 → 利润最低 → 其余按利润降序。
 * 同一方案不会重复占两列。
 */
function orderedPlans() {
    if (!state.plans.length) return [];
    const base = state.plans.find((p) => p.id === state.baselineId) || state.plans[0];
    const rest = state.plans.filter((p) => p !== base);
    const desc = [...rest].sort((a, b) => b.metrics.profit - a.metrics.profit);
    const asc = [...rest].sort((a, b) => a.metrics.profit - b.metrics.profit);
    const order = [base];
    [desc[0], asc[0]].forEach((candidate) => {
        if (candidate && !order.includes(candidate)) order.push(candidate);
    });
    desc.forEach((plan) => { if (!order.includes(plan)) order.push(plan); });
    return order;
}

async function main() {
    const urlParams = new URLSearchParams(window.location.search);
    const workspaceId = urlParams.get('workspaceId');
    const planIds = (urlParams.get('planIds') || '').split(',').map((x) => x.trim()).filter(Boolean);

    if (!workspaceId || planIds.length < 2) {
        showFatal('缺少参数：请在工作台勾选至少 2 个方案后点「对比」');
        return;
    }

    const repoWorkspace = new Repository_Workspace();
    await repoWorkspace.initDatabase();
    const workspace = await repoWorkspace.getWorkspaceById(workspaceId);
    repoWorkspace.close();
    if (!workspace) { showFatal('数据空间不存在'); return; }

    const repoGroup = new Repository_PlanGroup(workspaceId);
    await repoGroup.initDatabase();
    const repoMeta = new Repository_PlanMeta(workspaceId);
    await repoMeta.initDatabase();
    const repoParams = new Repository_PlanParams(workspaceId);
    await repoParams.initDatabase();
    const core = new SimulationCore();

    let skipped = 0;
    for (const planId of planIds) {
        const meta = await repoMeta.getPlanMetaById(planId);
        if (!meta) { skipped += 1; continue; }
        const params = await repoParams.getPlanParamsById(meta.id);
        if (!params || !isParamsComplete(params)) { skipped += 1; continue; }
        const group = await repoGroup.getPlanGroupById(meta.groupId);
        let report;
        try {
            report = core.runSimulation(params);
        } catch (error) {
            console.error('对比：方案计算失败', planId, error);
            skipped += 1;
            continue;
        }
        state.plans.push({
            id: meta.id,
            name: meta.name,
            groupName: group ? group.name : '(未知方案组)',
            metrics: buildMetrics(report, params),
        });
    }

    if (state.plans.length < 2) {
        showFatal('可对比的方案不足 2 个：售价、单量和商品信息齐全的方案才能参与对比');
        return;
    }

    state.workspace = workspace;
    state.skipped = skipped;
    state.baselineId = state.plans[0].id;

    renderHeader();
    renderBaselineSelect();
    renderTable();
    renderVerdict();
    bindToolbar();
    syncHScroll();

    $('cmpToolbar').hidden = false;
    $('cmpTableWrap').hidden = false;
    syncHScroll();
    document.title = '方案对比 - 全场景单品推演';
    document.body.dataset.ecomplanCompareReady = '1';

    try {
        window.ecomplanDebug?.publish({
            data: {
                workspace: { id: workspace.id, name: workspace.name },
                baselineId: state.baselineId,
                order: orderedPlans().map((p) => p.id),
                plans: state.plans.map((p) => ({ id: p.id, name: p.name, groupName: p.groupName, ...p.metrics })),
                skippedCount: skipped,
            },
        });
    } catch (error) {
        /* 观测接口异常不影响页面 */
    }
}

function showFatal(text) {
    const box = $('cmpFatal');
    const label = $('cmpFatalText');
    if (label) label.textContent = text;
    if (box) box.hidden = false;
    $('cmpSubtitle').textContent = text;
    window.ecomplanDebug?.fail(text);
}

function renderHeader() {
    const workspace = state.workspace;
    const crumbs = $('cmpCrumbs');
    if (crumbs) crumbs.textContent = `${workspace.name} / 方案对比`;
    const wsName = $('current-workspace-name');
    if (wsName) wsName.textContent = workspace.name;

    const base = state.plans.find((p) => p.id === state.baselineId);
    $('cmpSubtitle').textContent = `${state.plans.length} 个方案 · 基准：${base ? base.name : '—'}`
        + (state.skipped ? ` · 跳过 ${state.skipped} 个（参数不完整或已删除）` : '');
}

/** 基准下拉：切换后列顺序与差额重算 */
function renderBaselineSelect() {
    const select = $('cmpBaseline');
    if (!select) return;
    const ordered = orderedPlans();
    select.innerHTML = ordered
        .map((plan) => `<option value="${plan.id}"${plan.id === state.baselineId ? ' selected' : ''}>${escapeHtml(plan.name)}</option>`)
        .join('');
    select.onchange = () => {
        state.baselineId = select.value;
        renderHeader();
        renderTable();
        renderVerdict();
        applyToolbar();
        syncHScroll();
        try {
            window.ecomplanDebug?.publish({
                data: {
                    workspace: { id: state.workspace.id, name: state.workspace.name },
                    baselineId: state.baselineId,
                    order: orderedPlans().map((p) => p.id),
                    plans: state.plans.map((p) => ({ id: p.id, name: p.name, groupName: p.groupName, ...p.metrics })),
                    skippedCount: state.skipped,
                },
            });
        } catch (error) { /* 忽略 */ }
    };
}

function renderTable() {
    const plans = orderedPlans();
    const base = plans[0].metrics;

    const thead = $('cmpThead');
    thead.innerHTML = `<tr><th>指标</th>${plans.map((plan, index) => `
        <th data-plan-id="${plan.id}" title="设为基准">
            <span class="cmp-col-name">
                <b>${escapeHtml(plan.name)}${index === 0 ? '<span class="cmp-badge">基准</span>' : ''}</b>
                <span>${escapeHtml(plan.groupName)}</span>
            </span>
        </th>`).join('')}</tr>`;

    const table = $('cmpTable');
    if (table) table.style.minWidth = (176 + plans.length * 240) + 'px';
    if (!table.querySelector('colgroup')) {
        table.insertAdjacentHTML('afterbegin', `<colgroup><col class="cmp-col-metric">${plans.map(() => '<col>').join('')}</colgroup>`);
    }

    // 点列头切换基准
    thead.querySelectorAll('th[data-plan-id]').forEach((th) => {
        th.addEventListener('click', () => {
            const next = th.dataset.planId;
            if (!next || next === state.baselineId) return;
            state.baselineId = next;
            renderHeader();
            renderBaselineSelect();
            renderTable();
            renderVerdict();
            applyToolbar();
            syncHScroll();
        });
    });

    const tbody = $('cmpTbody');
    const html = [];

    for (const row of ROWS) {
        if (row.section) {
            html.push(`<tr class="cmp-section" data-tax="${row.tax ? '1' : '0'}"><th>${row.section}</th>${plans.map(() => '<td></td>').join('')}</tr>`);
            continue;
        }

        const values = plans.map((p) => p.metrics[row.key]);
        const numeric = values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null));
        const defined = numeric.filter((v) => v !== null);
        const allSame = defined.length === numeric.length && defined.every((v) => Math.abs(v - defined[0]) < 5e-7);

        let best = null;
        let worst = null;
        if (row.better && !allSame && defined.length === numeric.length) {
            best = row.better === 'high' ? Math.max(...numeric) : Math.min(...numeric);
            worst = row.better === 'high' ? Math.min(...numeric) : Math.max(...numeric);
        }

        const cells = plans.map((plan, index) => {
            const value = values[index];
            const text = formatValue(row.type, value);
            const classes = [];
            if (allSame) classes.push('is-same');
            if (best !== null && numeric[index] === best) classes.push('is-best');
            if (worst !== null && numeric[index] === worst && best !== worst) classes.push('is-worst');

            let deltaHtml = '';
            if (index > 0 && typeof value === 'number' && typeof base[row.key] === 'number') {
                deltaHtml = `<span class="cmp-delta">${formatDelta(row.type, value - base[row.key])}</span>`;
            }
            return `<td class="${classes.join(' ')}">${text}${deltaHtml}</td>`;
        }).join('');

        html.push(`<tr class="cmp-row" data-tax="${row.tax ? '1' : '0'}" data-same="${allSame ? '1' : '0'}"><th>${row.label}</th>${cells}</tr>`);
    }

    tbody.innerHTML = html.join('');
}

function renderVerdict() {
    const plans = state.plans;
    const pick = (key, mode) => {
        const sorted = [...plans].sort((a, b) => (mode === 'max' ? b.metrics[key] - a.metrics[key] : a.metrics[key] - b.metrics[key]));
        return sorted[0];
    };
    const profitHigh = pick('profit', 'max');
    const profitLow = pick('profit', 'min');
    const taxHigh = pick('profitAfterTax15', 'max');
    const taxLow = pick('profitAfterTax15', 'min');
    const card = (label, plan, value, positive) => `
        <div class="cmp-verdict-item">
            <div class="cmp-verdict-label">${label}</div>
            <div class="cmp-verdict-value ${positive ? 'is-pos' : 'is-neg'}">${escapeHtml(plan.name)} · ¥${money(value)}</div>
        </div>`;
    const box = $('cmpVerdict');
    box.innerHTML = card('利润最高', profitHigh, profitHigh.metrics.profit, true)
        + card('利润最低', profitLow, profitLow.metrics.profit, false)
        + '<div class="cmp-verdict-sep" aria-hidden="true"></div>'
        + card('税后利润最高', taxHigh, taxHigh.metrics.profitAfterTax15, true)
        + card('税后利润最低', taxLow, taxLow.metrics.profitAfterTax15, false);
    box.hidden = false;
}

/** 工具栏三个开关只影响显隐与着色，渲染后统一重放一次 */
function applyToolbar() {
    const diffOnly = $('cmpDiffOnly');
    const strong = $('cmpStrong');
    const withTax = $('cmpWithTax');
    const table = $('cmpTable');
    table?.classList.toggle('is-strong', !!strong?.checked);
    const hideSame = !!diffOnly?.checked;
    const hideTax = !withTax?.checked;
    for (const tr of document.querySelectorAll('#cmpTbody tr')) {
        const isTax = tr.dataset.tax === '1';
        const isSame = tr.dataset.same === '1';
        tr.classList.toggle('is-hidden', (hideSame && isSame) || (hideTax && isTax));
    }
}

function bindToolbar() {
    ['cmpDiffOnly', 'cmpStrong', 'cmpWithTax'].forEach((id) => {
        const el = $(id);
        el?.removeEventListener('change', applyToolbar);
        el?.addEventListener('change', applyToolbar);
    });
    applyToolbar();
}

/**
 * 顶部横向滚动条：D3 绘制的圆角轨道 + 可拖动滑块，与对比区双向同步。
 * 对比区自带滚动条已隐藏，用户只拖这一条（吸在顶栏下方，滚到哪都能拖）。
 */
const scrollbar = {
    bound: false,
    thumb: null,
    track: null,
};

function syncHScroll() {
    const host = $('cmpHScroll');
    const svgEl = $('cmpScrollSvg');
    const wrap = $('cmpTableWrap');
    const table = $('cmpTable');
    if (!host || !svgEl || !wrap || !table || typeof window.d3 === 'undefined') return;

    const scrollW = table.scrollWidth;
    const clientW = wrap.clientWidth;
    const need = scrollW > clientW + 1;
    host.hidden = !need;
    if (!need) return;

    const width = Math.max(80, host.clientWidth - 4);
    const height = 18;
    const trackH = 6;
    const minThumb = 48;
    const travel = Math.max(1, scrollW - clientW);
    const thumbW = Math.max(minThumb, Math.min(width, width * (clientW / scrollW)));

    const svg = d3.select(svgEl).attr('width', width + 4).attr('height', height);
    svg.selectAll('*').remove();

    if (!scrollbar.bound) {
        scrollbar.bound = true;
        scrollbar.track = svg.append('rect')
            .attr('class', 'cmp-sb-track')
            .attr('x', 2).attr('y', (height - trackH) / 2)
            .attr('width', width).attr('height', trackH)
            .attr('rx', trackH / 2).attr('fill', '#E4E4EA');
        scrollbar.thumb = svg.append('rect')
            .attr('class', 'cmp-sb-thumb')
            .attr('y', 2).attr('height', height - 4)
            .attr('rx', (height - 4) / 2)
            .attr('fill', '#B9BCC6')
            .style('cursor', 'grab');

        // 点轨道空白处 → 翻页
        scrollbar.track.style('cursor', 'pointer').on('click', (event) => {
            const target = $('cmpTableWrap');
            if (!target) return;
            const box = svgEl.getBoundingClientRect();
            const ratio = (event.clientX - box.left - 2) / Math.max(1, width);
            target.scrollLeft = ratio * (target.scrollWidth - target.clientWidth);
        });

        // 拖动滑块
        const drag = d3.drag()
            .on('start', function () {
                d3.select(this).attr('fill', '#8E93A1').style('cursor', 'grabbing');
            })
            .on('drag', (event) => {
                const w = $('cmpTableWrap');
                const t = $('cmpScrollSvg');
                if (!w || !t) return;
                const trackWidth = t.clientWidth || 1;
                const thumbWidth = Number(scrollbar.thumb.attr('width')) || minThumb;
                const usable = Math.max(1, trackWidth - thumbWidth - 4);
                const ratio = Math.min(1, Math.max(0, event.x / usable));
                w.scrollLeft = ratio * (w.scrollWidth - w.clientWidth);
            })
            .on('end', function () {
                d3.select(this).attr('fill', '#B9BCC6').style('cursor', 'grab');
            });
        scrollbar.thumb.call(drag);

        // 对比区滚动 → 滑块跟着走
        wrap.addEventListener('scroll', () => updateThumb(), { passive: true });
        // 鼠标滚轮在滚动条上也能横向滚
        host.addEventListener('wheel', (event) => {
            const target = $('cmpTableWrap');
            if (!target) return;
            target.scrollLeft += event.deltaY + event.deltaX;
            event.preventDefault();
        }, { passive: false });
        window.addEventListener('resize', () => syncHScroll());
    }

    scrollbar.track.attr('width', width);
    scrollbar.thumb.attr('width', thumbW).attr('height', height - 4).attr('rx', (height - 4) / 2);
    scrollbar.thumb.attr('data-travel', String(travel));
    updateThumb();
}

/** 按当前 scrollLeft 摆放滑块 */
function updateThumb() {
    const wrap = $('cmpTableWrap');
    const svgEl = $('cmpScrollSvg');
    if (!wrap || !svgEl || !scrollbar.thumb) return;
    const trackWidth = (svgEl.clientWidth || 1) - 4;
    const thumbWidth = Number(scrollbar.thumb.attr('width')) || 48;
    const usable = Math.max(1, trackWidth - thumbWidth);
    const travel = Math.max(1, wrap.scrollWidth - wrap.clientWidth);
    const ratio = Math.min(1, Math.max(0, wrap.scrollLeft / travel));
    scrollbar.thumb.attr('x', 2 + ratio * usable);
}

function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

main().catch((error) => {
    console.error('方案对比初始化失败', error);
    showFatal('方案对比初始化失败：' + (error && error.message ? error.message : error));
});
