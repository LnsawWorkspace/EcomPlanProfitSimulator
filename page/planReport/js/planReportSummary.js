/**
 * 方案汇总报告
 * URL: planReportSummary.html?workspaceId=xxx&planIds=id1,id2,...
 *
 * 规则：
 *  - 绝对量（单量/金额/成本/利润/损失）各方案直接相加；
 *  - 率指标按加权计算（利润合计 ÷ 收入合计 等），不做率的平均；
 *  - 不画图，只出卡片 + 三张表。
 */
import { Repository_Workspace } from '../../../repository/Repository_Workspace.js';
import { Repository_PlanGroup } from '../../../repository/Repository_PlanGroup.js';
import { Repository_PlanMeta } from '../../../repository/Repository_PlanMeta.js';
import { Repository_PlanParams } from '../../../repository/Repository_PlanParams.js';
import { SimulationCore } from '../../../service/SimulationCore.js';
// 格式化层唯一入口：toFixed / toLocaleString / 千分位只在 Format.js 里出现
import * as Format from '../../../infrastructure/utils/Format.js';

const $ = (id) => document.getElementById(id);

/** Money / Decimal / 数字 统一转 number */
function num(value) {
    if (value === null || value === undefined) return 0;
    if (typeof value === 'number') return value;
    if (typeof value.toNumber === 'function') return value.toNumber();
    const n = Number(value);
    return Number.isNaN(n) ? 0 : n;
}

/** 金额统一保留 4 位（与单方案报告页一致）；nil → 0.0000（沿袭旧行为） */
function money(value) {
    return Format.fmtMoney(value, { digits: 4, nil: '0.0000' });
}

function percent(value) {
    return Format.fmtPercent(value, { digits: 4, nil: '0.0000%' });
}

/** 分母为 0 时显示 --（与报告页一致） */
function percentOrDash(dividend, divisor) {
    if (!divisor) return Format.DASH;
    return percent(dividend / divisor);
}

/** 汇总求和时抹掉浮点尾巴 */
function round4(value) {
    return Math.round(num(value) * 10000) / 10000;
}

function count(value) {
    return Format.fmtCount(value, { nil: '0' });
}

function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** 单方案报告 → 汇总需要的数值 */
function pickNumbers(report) {
    const sales = report.modelReportSalesRevenue;
    const goods = report.modelReportGoodsCost;
    const gift = report.modelReportGiftCost;
    const perOrder = report.modelreportEnpensePerOrder;
    const mnPerOrder = report.modelreportEnpenseMNPerOrder;
    const fixed = report.modelReportEnpenseFixed;
    const advertising = report.modelReportAdvertising;
    const ext = report.modelReportExt;

    return {
        orderCount: num(sales.订单数量_退款前),
        validCount: num(sales.订单数量_退款后),
        gmv: num(sales.GMV_退款前),
        saleAmount: num(sales.销售金额_退款后),
        revenue: num(sales.收入_退款后),
        adCost: num(advertising.广告费用_有效成本),
        totalCost: num(ext.总成本),
        profit: num(ext.利润),
        refundCost: num(ext.因退款造成的成本损失),
        refundProfit: num(ext.因退款造成的利润损失),
        costItems: {
            goods: num(goods.商品成本_有效成本),
            gift: num(gift.赠品成本_有效成本),
            perOrder: num(perOrder.费用成本_有效成本),
            mnPerOrder: num(mnPerOrder.费用成本_有效成本),
            fixed: num(fixed.费用成本),
            advertising: num(advertising.广告费用_有效成本),
        },
        refundItems: {
            goods: num(goods.商品成本_总退款损失),
            gift: num(gift.赠品成本_总退款损失),
            perOrder: num(perOrder.费用成本_总退款损失),
            mnPerOrder: num(mnPerOrder.费用成本_总退款损失),
            advertising: num(advertising.广告费用_总退款损失),
        },
    };
}

async function main() {
    const urlParams = new URLSearchParams(window.location.search);
    const workspaceId = urlParams.get('workspaceId');
    const planIdsRaw = urlParams.get('planIds');
    const planIds = (planIdsRaw || '').split(',').map((x) => x.trim()).filter(Boolean);

    const subtitle = $('summarySubtitle');
    if (!workspaceId || planIds.length === 0) {
        subtitle.textContent = '缺少参数：请从工作台勾选方案后点「查看汇总报告」';
        window.ecomplanDebug?.fail('缺少 workspaceId 或 planIds');
        return;
    }

    // 打开数据库
    const repositoryWorkspace = new Repository_Workspace();
    await repositoryWorkspace.initDatabase();
    const workspace = await repositoryWorkspace.getWorkspaceById(workspaceId);
    repositoryWorkspace.close();
    if (!workspace) {
        subtitle.textContent = '数据空间不存在';
        window.ecomplanDebug?.fail('数据空间不存在');
        return;
    }

    const repositoryPlanGroup = new Repository_PlanGroup(workspaceId);
    await repositoryPlanGroup.initDatabase();
    const repositoryPlanMeta = new Repository_PlanMeta(workspaceId);
    await repositoryPlanMeta.initDatabase();
    const repositoryPlanParams = new Repository_PlanParams(workspaceId);
    await repositoryPlanParams.initDatabase();

    const simulationCore = new SimulationCore();
    const plans = [];
    const skipped = [];

    for (const planId of planIds) {
        const meta = await repositoryPlanMeta.getPlanMetaById(planId);
        if (!meta) { skipped.push(planId); continue; }
        const params = await repositoryPlanParams.getPlanParamsById(meta.id);
        if (!params) { skipped.push(planId); continue; }
        const group = await repositoryPlanGroup.getPlanGroupById(meta.groupId);
        let report;
        try {
            report = simulationCore.runSimulation(params);
        } catch (error) {
            console.error('汇总：方案计算失败', planId, error);
            skipped.push(planId);
            continue;
        }
        plans.push({
            id: meta.id,
            name: meta.name,
            groupName: group ? group.name : '(未知方案组)',
            numbers: pickNumbers(report),
            report,
        });
    }

    if (plans.length === 0) {
        subtitle.textContent = '勾选的方案都不存在（可能已被删除）';
        window.ecomplanDebug?.fail('没有可汇总的方案');
        return;
    }

    // 汇总
    const totals = {
        orderCount: 0, validCount: 0, gmv: 0, saleAmount: 0, revenue: 0, adCost: 0,
        totalCost: 0, profit: 0, refundCost: 0, refundProfit: 0,
    };
    const costTotals = { goods: 0, gift: 0, perOrder: 0, mnPerOrder: 0, fixed: 0, advertising: 0 };
    const refundTotals = { goods: 0, gift: 0, perOrder: 0, mnPerOrder: 0, advertising: 0 };
    for (const plan of plans) {
        const n = plan.numbers;
        for (const key of Object.keys(totals)) totals[key] += n[key];
        for (const key of Object.keys(costTotals)) costTotals[key] += n.costItems[key];
        for (const key of Object.keys(refundTotals)) refundTotals[key] += n.refundItems[key];
    }
    for (const key of Object.keys(totals)) totals[key] = round4(totals[key]);
    for (const key of Object.keys(costTotals)) costTotals[key] = round4(costTotals[key]);
    for (const key of Object.keys(refundTotals)) refundTotals[key] = round4(refundTotals[key]);
    const rates = {
        profitRate: totals.revenue === 0 ? null : round4(totals.profit / totals.revenue),
        costProfitRate: totals.totalCost === 0 ? null : round4(totals.profit / totals.totalCost),
        adReturnRate: totals.adCost === 0 ? null : round4(totals.profit / totals.adCost),
    };

    // 头部
    subtitle.textContent = `${workspace.name || '数据空间'} · 已汇总 ${plans.length} 个方案${skipped.length ? `（跳过 ${skipped.length} 个已删除/无效）` : ''}`;
    $('summaryPlans').innerHTML = plans
        .map((plan) => `<span class="summary-plan-chip" title="${escapeHtml(plan.groupName)}">${escapeHtml(plan.name)}</span>`)
        .join('');

    // 卡片
    $('totalOrderCount').textContent = count(totals.orderCount);
    $('totalValidOrderCount').textContent = count(totals.validCount);
    $('totalGMV').textContent = '¥ ' + money(totals.gmv);
    $('totalSaleAmount').textContent = '¥ ' + money(totals.saleAmount);
    $('totalRevenue').textContent = '¥ ' + money(totals.revenue);
    $('totalAdvertisingMoney').textContent = '¥ ' + money(totals.adCost);
    $('totalCost').textContent = '¥ ' + money(totals.totalCost);
    $('totalProfit').textContent = '¥ ' + money(totals.profit);
    $('totalROI_Advertising').textContent = percentOrDash(totals.profit, totals.adCost);
    $('totalROI_Business').textContent = percentOrDash(totals.profit, totals.totalCost);
    $('totalProfit_Per').textContent = percentOrDash(totals.profit, totals.revenue);
    $('totalRefundCost').textContent = '¥ ' + money(totals.refundCost);
    $('totalRefundProfit').textContent = '¥ ' + money(totals.refundProfit);
    $('totalProfit').className = 'stat-value ' + (totals.profit >= 0 ? 'positive' : 'negative');

    // 方案明细表
    const planBody = $('summaryPlanBody');
    planBody.innerHTML = plans.map((plan) => {
        const n = plan.numbers;
        return `<tr>
            <td>${escapeHtml(plan.name)}</td>
            <td class="text-muted">${escapeHtml(plan.groupName)}</td>
            <td class="text-end">${count(n.orderCount)}</td>
            <td class="text-end">¥ ${money(n.revenue)}</td>
            <td class="text-end">¥ ${money(n.adCost)}</td>
            <td class="text-end">¥ ${money(n.totalCost)}</td>
            <td class="text-end ${n.profit >= 0 ? '' : 'text-danger'}">¥ ${money(n.profit)}</td>
            <td class="text-end">${percentOrDash(n.profit, n.revenue)}</td>
            <td class="text-end">${percentOrDash(n.profit, n.totalCost)}</td>
            <td class="text-end">${percentOrDash(n.profit, n.adCost)}</td>
        </tr>`;
    }).join('');
    $('summaryPlanFoot').innerHTML = `<tr class="fw-bold">
        <td>合计</td>
        <td class="text-muted">${plans.length} 个方案</td>
        <td class="text-end">${count(totals.orderCount)}</td>
        <td class="text-end">¥ ${money(totals.revenue)}</td>
        <td class="text-end">¥ ${money(totals.adCost)}</td>
        <td class="text-end">¥ ${money(totals.totalCost)}</td>
        <td class="text-end ${totals.profit >= 0 ? '' : 'text-danger'}">¥ ${money(totals.profit)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.revenue)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.totalCost)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.adCost)}</td>
    </tr>`;

    // 按方案组小计
    const groupMap = new Map();
    for (const plan of plans) {
        const key = plan.groupName || '(未知方案组)';
        if (!groupMap.has(key)) groupMap.set(key, { name: key, count: 0, orderCount: 0, revenue: 0, totalCost: 0, profit: 0 });
        const item = groupMap.get(key);
        item.count += 1;
        item.orderCount += plan.numbers.orderCount;
        item.revenue += plan.numbers.revenue;
        item.totalCost += plan.numbers.totalCost;
        item.profit += plan.numbers.profit;
    }
    const groups = [...groupMap.values()].sort((a, b) => b.profit - a.profit);
    $('summaryGroupBody').innerHTML = groups.map((g) => `<tr>
        <td>${escapeHtml(g.name)}</td>
        <td class="text-end">${g.count}</td>
        <td class="text-end">${count(g.orderCount)}</td>
        <td class="text-end">¥ ${money(g.revenue)}</td>
        <td class="text-end">¥ ${money(g.totalCost)}</td>
        <td class="text-end ${g.profit >= 0 ? '' : 'text-danger'}">¥ ${money(g.profit)}</td>
        <td class="text-end">${percentOrDash(g.profit, g.revenue)}</td>
        <td class="text-end">${percentOrDash(g.profit, g.totalCost)}</td>
    </tr>`).join('');
    $('summaryGroupFoot').innerHTML = `<tr class="fw-bold">
        <td>合计</td>
        <td class="text-end">${plans.length}</td>
        <td class="text-end">${count(totals.orderCount)}</td>
        <td class="text-end">¥ ${money(totals.revenue)}</td>
        <td class="text-end">¥ ${money(totals.totalCost)}</td>
        <td class="text-end ${totals.profit >= 0 ? '' : 'text-danger'}">¥ ${money(totals.profit)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.revenue)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.totalCost)}</td>
    </tr>`;

    // ---------- 明细表：跨方案按名称合并 ----------
    const detailMaps = { goods: new Map(), gifts: new Map(), perOrder: new Map(), mnPerOrder: new Map(), fixed: new Map() };
    const adMerged = new Map();
    const blank = () => ({ effective: 0, afterRefund: 0, extraTax: 0, loss: 0, bef: 0, ing: 0, aft: 0 });
    const ensure = (map, key) => {
        if (!map.has(key)) map.set(key, blank());
        return map.get(key);
    };
    for (const plan of plans) {
        const report = plan.report;
        (report.modelReportGoodsCost?.明细 || []).forEach((item) => {
            const o = ensure(detailMaps.goods, item.商品名称);
            o.effective += num(item.商品成本_有效成本);
            o.afterRefund += num(item.商品成本_退款后);
            o.loss += num(item.商品成本_总退款损失);
            o.bef += num(item.商品成本_售前损失);
            o.ing += num(item.商品成本_售中损失);
            o.aft += num(item.商品成本_售后损失);
        });
        (report.modelReportGiftCost?.明细 || []).forEach((item) => {
            const o = ensure(detailMaps.gifts, item.赠品名称);
            o.effective += num(item.赠品成本_有效成本);
            o.afterRefund += num(item.赠品成本_退款后);
            o.extraTax += num(item.赠品成本_额外缴税);
            o.loss += num(item.赠品成本_总退款损失);
            o.bef += num(item.赠品成本_售前损失);
            o.ing += num(item.赠品成本_售中损失);
            o.aft += num(item.赠品成本_售后损失);
        });
        (report.modelreportEnpensePerOrder?.明细 || []).forEach((item) => {
            const o = ensure(detailMaps.perOrder, item.费用名称);
            o.effective += num(item.费用成本_有效成本);
            o.afterRefund += num(item.费用成本_退款后);
            o.loss += num(item.费用成本_总退款损失);
            o.bef += num(item.费用成本_售前损失);
            o.ing += num(item.费用成本_售中损失);
            o.aft += num(item.费用成本_售后损失);
        });
        (report.modelreportEnpenseMNPerOrder?.明细 || []).forEach((item) => {
            const o = ensure(detailMaps.mnPerOrder, item.费用名称);
            o.effective += num(item.费用成本_有效成本);
            o.afterRefund += num(item.费用成本_退款后);
            o.loss += num(item.费用成本_总退款损失);
            o.bef += num(item.费用成本_售前损失);
            o.ing += num(item.费用成本_售中损失);
            o.aft += num(item.费用成本_售后损失);
        });
        (report.modelReportEnpenseFixed?.明细 || []).forEach((item) => {
            const o = ensure(detailMaps.fixed, item.费用名称);
            o.effective += num(item.费用成本);
            o.afterRefund += num(item.费用成本);
        });
        const ad = report.modelReportAdvertising;
        if (ad && ad.广告名称 && ad.广告名称.trim() !== '') {
            const adName = ad.广告名称.trim();
            if (!adMerged.has(adName)) adMerged.set(adName, { effective: 0, loss: 0 });
            const o = adMerged.get(adName);
            o.effective += num(ad.广告费用_有效成本);
            o.loss += num(ad.广告费用_总退款损失);
        }
    }

    const moneyCell = (v) => `<td class="text-end">¥ ${money(v)}</td>`;
    const renderDetail = (map, tbodyId, tfootId, options = {}) => {
        const rows = [...map.entries()].map(([name, o]) => ({ name, ...o })).sort((a, b) => b.effective - a.effective);
        const rowTotal = rows.reduce((acc, row) => {
            for (const key of ['effective', 'afterRefund', 'extraTax', 'loss', 'bef', 'ing', 'aft']) acc[key] = (acc[key] || 0) + row[key];
            return acc;
        }, {});
        $(tbodyId).innerHTML = rows.map((row) => `<tr>
            <td>${escapeHtml(row.name)}</td>
            ${options.showType ? `<td>${escapeHtml(row.type || '')}</td>` : ''}
            ${moneyCell(row.effective)}${moneyCell(row.afterRefund)}${options.showExtraTax ? moneyCell(row.extraTax) : ''}
            ${moneyCell(row.loss)}${moneyCell(row.bef)}${moneyCell(row.ing)}${moneyCell(row.aft)}
        </tr>`).join('');
        $(tfootId).innerHTML = `<tr class="fw-bold">
            <td>合计</td>${options.showType ? '<td></td>' : ''}
            ${moneyCell(rowTotal.effective)}${moneyCell(rowTotal.afterRefund)}${options.showExtraTax ? moneyCell(rowTotal.extraTax) : ''}
            ${moneyCell(rowTotal.loss)}${moneyCell(rowTotal.bef)}${moneyCell(rowTotal.ing)}${moneyCell(rowTotal.aft)}
        </tr>`;
    };
    renderDetail(detailMaps.goods, 'summaryGoodsBody', 'summaryGoodsFoot');
    renderDetail(detailMaps.gifts, 'summaryGiftBody', 'summaryGiftFoot', { showExtraTax: true });

    // 运营成本：三种类型合并一张表，加「类型」列
    const typeLabels = { perOrder: '每单支出', mnPerOrder: '部分订单支出', fixed: '固定支出' };
    const expenseMap = new Map();
    for (const [type, map] of Object.entries(detailMaps)) {
        if (type === 'goods' || type === 'gifts') continue;
        for (const [name, values] of map.entries()) {
            const key = type + '::' + name;
            if (!expenseMap.has(key)) expenseMap.set(key, { name, type: typeLabels[type] || type, ...blank() });
            const target = expenseMap.get(key);
            for (const field of Object.keys(blank())) target[field] += values[field] || 0;
        }
    }
    renderDetail(expenseMap, 'summaryExpenseBody', 'summaryExpenseFoot', { showType: true });

    // ---------- 汇总瀑布图 ----------
    const waterfallData = [];
    const pushWaterfall = (label, value, fill) => {
        const cost = round4(value);
        if (!cost) return;
        const lastEnd = waterfallData.length ? waterfallData[waterfallData.length - 1].end : 0;
        waterfallData.push({ label, start: lastEnd, end: lastEnd - cost, fill });
    };
    waterfallData.push({ label: '收入', start: 0, end: totals.revenue, fill: '#2979FF' });
    for (const [name, o] of [...detailMaps.goods.entries()].sort((a, b) => b[1].effective - a[1].effective)) pushWaterfall('商品：' + name, o.effective, '#81C784');
    for (const [name, o] of [...detailMaps.gifts.entries()].sort((a, b) => b[1].effective - a[1].effective)) pushWaterfall('赠品：' + name, o.effective, '#AED581');
    if (adMerged.size > 0) {
        for (const [name, o] of adMerged.entries()) pushWaterfall('广告：' + name, o.effective, '#64B5F6');
    } else {
        pushWaterfall('广告费', totals.adCost, '#64B5F6');
    }
    for (const [name, o] of [...detailMaps.perOrder.entries()].sort((a, b) => b[1].effective - a[1].effective)) pushWaterfall('费用：' + name, o.effective, '#FFD54F');
    for (const [name, o] of [...detailMaps.mnPerOrder.entries()].sort((a, b) => b[1].effective - a[1].effective)) pushWaterfall('费用：' + name, o.effective, '#FFB74D');
    for (const [name, o] of [...detailMaps.fixed.entries()].sort((a, b) => b[1].effective - a[1].effective)) pushWaterfall('费用：' + name, o.effective, '#A1887F');
    waterfallData.push({ label: '利润', start: 0, end: totals.profit, fill: '#7C4DFF' });
    renderWaterfall(waterfallData);

    // ---------- 两张矩形图（同名项目合并，数据结构与单方案报告一致） ----------
    const itemChildren = (map, field = 'effective', prefix = '') => [...map.entries()]
        .map(([name, o]) => ({ name: prefix + name, value: round4(o[field]) }))
        .filter((item) => item.value > 0);
    const sumField = (map, field) => round4([...map.values()].reduce((sum, o) => sum + (o[field] || 0), 0));
    const costTree = [
        { name: '商品成本', value: sumField(detailMaps.goods, 'effective'), children: itemChildren(detailMaps.goods, 'effective', '商品：') },
        { name: '赠品成本', value: sumField(detailMaps.gifts, 'effective'), children: itemChildren(detailMaps.gifts, 'effective', '赠品：') },
        { name: '每单支出', value: sumField(detailMaps.perOrder, 'effective'), children: itemChildren(detailMaps.perOrder) },
        { name: '比例支出', value: sumField(detailMaps.mnPerOrder, 'effective'), children: itemChildren(detailMaps.mnPerOrder) },
        { name: '固定支出', value: sumField(detailMaps.fixed, 'effective'), children: itemChildren(detailMaps.fixed) },
        { name: '推广成本', value: round4(totals.adCost) },
    ].filter((node) => node.value > 0);
    const adLossTotal = round4([...adMerged.values()].reduce((sum, o) => sum + (o.loss || 0), 0));
    const refundTree = [
        { name: '商品损失', value: sumField(detailMaps.goods, 'loss'), children: itemChildren(detailMaps.goods, 'loss', '商品：') },
        { name: '赠品成本', value: sumField(detailMaps.gifts, 'loss'), children: itemChildren(detailMaps.gifts, 'loss', '赠品：') },
        { name: '每单支出', value: sumField(detailMaps.perOrder, 'loss'), children: itemChildren(detailMaps.perOrder, 'loss') },
        { name: '比例支出', value: sumField(detailMaps.mnPerOrder, 'loss'), children: itemChildren(detailMaps.mnPerOrder, 'loss') },
        { name: '推广成本', value: adLossTotal },
    ].filter((node) => node.value > 0);
    renderTreemap('summaryCostTreemap', costTree, '成本结构');
    renderTreemap('summaryRefundTreemap', refundTree, '退款损失');
    window.addEventListener('resize', () => {
        ['summaryCostTreemap', 'summaryRefundTreemap'].forEach((id) => {
            const el = document.getElementById(id);
            const chart = (el && window.echarts) ? window.echarts.getInstanceByDom(el) : null;
            chart?.resize();
        });
    });

    // 回工作台
    $('backToWorkbenchBtn')?.addEventListener('click', () => {
        window.location.href = '../workbench/workbench.html';
    });

    // 发布给调试接口
    const result = {
        workspace: { id: workspace.id, name: workspace.name },
        planCount: plans.length,
        skippedPlanIds: skipped,
        totals,
        rates: {
            利润率: rates.profitRate,
            成本利润率: rates.costProfitRate,
            推广回报率: rates.adReturnRate,
        },
        costStructure: costTotals,
        refundCostStructure: refundTotals,
        waterfall: waterfallData,
        charts: { costStructure: costTree, refundStructure: refundTree },
        details: {
            goods: [...detailMaps.goods.entries()].map(([name, o]) => ({ name, ...o })),
            gifts: [...detailMaps.gifts.entries()].map(([name, o]) => ({ name, ...o })),
            expenses: [...expenseMap.values()],
        },
        plans: plans.map((plan) => ({
            id: plan.id,
            name: plan.name,
            groupName: plan.groupName,
            ...plan.numbers,
        })),
    };
    window.ecomplanDebug?.publish({ data: result });
    document.body.dataset.ecomplanSummaryReady = '1';
}

/** 汇总瀑布图（复用单方案报告的画法） */
function renderWaterfall(data) {
    if (!window.d3 || !document.getElementById('revenueAndCostWaterfallChart')) return;
    const labels = data.map((d) => d.label);
    const svgTest = d3.select('body').append('svg').attr('visibility', 'hidden').style('position', 'absolute').style('left', '-9999px');
    const testText = svgTest.append('g').attr('class', 'y axis');
    let maxWidth = 0;
    labels.forEach((txt) => { const t = testText.append('text').text(txt); const w = t.node().getBBox().width; if (w > maxWidth) maxWidth = w; t.remove(); });
    svgTest.remove();

    const viewBoxWidth = 900, viewBoxHeight = data.length * 26;
    const margin = { top: 10, right: 10, bottom: 40, left: maxWidth + 30 };
    const width = viewBoxWidth - margin.left - margin.right;
    const height = viewBoxHeight - margin.top - margin.bottom;

    const svg = d3.select('#revenueAndCostWaterfallChart')
        .attr('viewBox', `0 0 ${viewBoxWidth} ${viewBoxHeight}`)
        .attr('preserveAspectRatio', 'xMidYMid meet');
    svg.selectAll('*').remove();
    const chart = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const y = d3.scaleBand().domain(labels).range([0, height]).padding(0);
    const xMin = Math.min(0, d3.min(data, (d) => Math.min(d.start, d.end)));
    const xMax = Math.max(0, d3.max(data, (d) => Math.max(d.start, d.end)));
    const x = d3.scaleLinear().domain([xMin - 120, xMax + 120]).range([0, width]);

    const yAxis = chart.append('g').attr('class', 'y axis').call(d3.axisLeft(y).tickSize(0));
    yAxis.select('.domain').remove();
    yAxis.selectAll('text').attr('text-anchor', 'start').attr('x', -margin.left + 8);

    const xAxis = chart.append('g').attr('class', 'x grid').attr('transform', 'translate(0,0)')
        .call(d3.axisBottom(x).ticks(10).tickSize(height));
    xAxis.select('.domain').remove();

    chart.selectAll('rect.bar').data(data).join('rect')
        .attr('y', (d) => y(d.label))
        .attr('height', y.bandwidth())
        .attr('x', (d) => x(Math.min(d.start, d.end)))
        .attr('width', (d) => Math.abs(x(d.end) - x(d.start)))
        .attr('fill', (d) => d.fill)
        .attr('class', 'bar');

    if (data.some((d) => d.end < 0 || d.start < 0)) {
        xAxis.selectAll('g.tick').each(function () {
            if (d3.select(this).select('text').text() === '0') d3.select(this).select('line').remove();
        });
        chart.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', height)
            .attr('stroke', 'red').attr('stroke-width', 0.5);
    }
}

/** 汇总矩形图（ECharts 配置与单方案报告完全一致） */
function renderTreemap(domId, treeData, titleText) {
    const el = document.getElementById(domId);
    if (!el || !window.echarts) return;
    const myChart = window.echarts.getInstanceByDom(el) || window.echarts.init(el);
    const option = {
        title: {
            text: titleText,
        },
        tooltip: {
            trigger: 'item',
        },
        grid: {
            top: '70%',
        },
        series: [
            {
                name: titleText,
                type: 'treemap',
                data: treeData,
                emphasis: {
                    itemStyle: {
                        shadowBlur: 10,
                        shadowOffsetX: 0,
                        shadowColor: 'rgba(0, 0, 0, 0.5)',
                    },
                },
            },
        ],
    };
    myChart.setOption(option, true);
}

main().catch((error) => {
    console.error('汇总报告初始化失败', error);
    const subtitle = document.getElementById('summarySubtitle');
    if (subtitle) subtitle.textContent = '汇总报告初始化失败：' + (error && error.message ? error.message : error);
    window.ecomplanDebug?.fail('汇总报告初始化失败');
});
