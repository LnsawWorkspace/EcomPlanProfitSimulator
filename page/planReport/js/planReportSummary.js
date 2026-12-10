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
import { showRevenueAndCostWaterfallChart } from './report/charts.js';
import { calcVat } from './report/tax.js';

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
    return Format.fmtMoney(value, { digits: 2, nil: '0.00' });
}

function percent(value) {
    return Format.fmtPercent(value, { digits: 2, nil: '0.00%' });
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
        // 售价 / 单量 / 商品 缺任一项的方案不参与汇总（算出来的数没有意义）
        if (!isParamsComplete(params)) { skipped.push(planId); continue; }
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
            params,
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

    // ---------- 汇总范围 ----------
    $('summaryPlans').innerHTML = plans
        .map((plan) => '<div class="rp-group-row"><span>' + escapeHtml(plan.name) + '</span><b>' + escapeHtml(plan.groupName || '') + '</b></div>')
        .join('');
    $('summaryPlanCount').textContent = plans.length + ' 个方案';

    // ---------- 关键比率 ----------
    const refundRate = totals.gmv > 0 ? (1 - totals.saleAmount / totals.gmv) * 100 : 0;
    const effectiveRate = totals.orderCount > 0 ? (totals.validCount / totals.orderCount) * 100 : 0;
    const taxRate = totals.saleAmount > 0 ? (1 - totals.revenue / totals.saleAmount) * 100 : 0;

    // ---------- 收入与利润 ----------
    $('totalRevenue').textContent = money(totals.revenue);
    $('totalSaleAmount').textContent = money(totals.saleAmount);
    $('totalGMV').textContent = money(totals.gmv);
    $('totalCost').textContent = money(totals.totalCost);
    $('summaryGoodsCost').textContent = money(costTotals.goods + costTotals.gift);
    $('totalAdvertisingMoney').textContent = money(totals.adCost);
    $('totalProfit').textContent = '¥' + money(totals.profit);
    $('totalProfit_Per').textContent = percentOrDash(totals.profit, totals.revenue);
    $('totalROI_Business').textContent = percentOrDash(totals.profit, totals.totalCost);
    $('profit-state').textContent = totals.profit >= 0 ? '盈利' : '亏损';
    document.getElementById('profit-card')?.classList.toggle('is-negative', totals.profit < 0);

    // ---------- 收入漏斗 ----------
    $('totalOrderCount').textContent = count(totals.orderCount);
    $('funnelGmv').textContent = money(totals.gmv);
    $('totalValidOrderCount').textContent = count(totals.validCount);
    $('funnelSaleAmount').textContent = money(totals.saleAmount);
    $('funnelRevenue').textContent = money(totals.revenue);
    $('funnelRefundRate').textContent = refundRate.toFixed(2) + '%';
    $('funnelTaxRate').textContent = totals.saleAmount > 0 ? taxRate.toFixed(2) + '%' : '--';
    $('eqRevenue').textContent = money(totals.revenue);
    $('eqCost').textContent = money(totals.totalCost);
    $('eqProfit').textContent = '¥' + money(totals.profit);
    $('eqProfit').classList.toggle('neg', totals.profit < 0);

    // ---------- 关键效率 ----------
    const profitRateValue = totals.revenue ? (totals.profit / totals.revenue) * 100 : 0;
    const costProfitRateValue = totals.totalCost ? (totals.profit / totals.totalCost) * 100 : 0;
    $('gaugeProfitRate').textContent = percentOrDash(totals.profit, totals.revenue);
    $('gaugeCostProfitRate').textContent = percentOrDash(totals.profit, totals.totalCost);
    paintGauge('profitRateGauge', profitRateValue);
    paintGauge('costProfitRateGauge', costProfitRateValue);
    $('effectiveOrderRate').textContent = effectiveRate.toFixed(2) + '%';
    $('keyRefundRate').textContent = refundRate.toFixed(2) + '%';
    paintMeter('effectiveOrderRate', effectiveRate / 100, 'positive');
    paintMeter('refundRate', refundRate / 100, 'refund');

    // ---------- 广告与退款 ----------
    $('adCostTotal').textContent = money(totals.adCost);
    $('totalROI_Advertising').textContent = percentOrDash(totals.profit, totals.adCost);
    $('adCostRatio').textContent = totals.revenue ? ((totals.adCost / totals.revenue) * 100).toFixed(2) + '%' : '--';
    $('totalRefundCost').textContent = money(totals.refundCost);
    $('totalRefundProfit').textContent = money(totals.refundProfit);
    $('refundRateText').textContent = refundRate.toFixed(2) + '%';
    $('refundEffOrders').textContent = count(totals.validCount);
    $('refundGrossOrders').textContent = count(totals.orderCount);

    // ---------- 增值税与企业所得税 ----------
    // 增值税：销项 − 进项 + 视同销售。三项都是线性可加的，逐方案取数与合计后相减结果相同。
    const vatTotals = { output: 0, input: 0, deemed: 0 };
    for (const plan of plans) {
        const vat = calcVat(plan.report, plan.params?.modelPlanParamsAdvertising?.inputRate);
        for (const key of Object.keys(vatTotals)) vatTotals[key] += num(vat[key]);
    }
    const vatPayable = vatTotals.output - vatTotals.input + vatTotals.deemed;

    // 广告费扣除限额：按公司当年合计销售（营业）收入算一个总限额，
    // 再用合计广告费去比，超出部分才是合计调增。
    // 不能逐方案算调增再相加：某方案广告费低于自己的限额时，那部分额度在公司层面本可抵其他方案的超额，
    // 逐方案 max(0, …) 会把它丢掉，导致调增被高估。
    const adCap15 = totals.revenue * 0.15;
    const adCap30 = totals.revenue * 0.30;
    const adjustment15 = Math.max(0, totals.adCost - adCap15);
    const adjustment30 = Math.max(0, totals.adCost - adCap30);

    // 企业所得税：同样按公司层面，用合计应纳税所得额算一次税（亏损方案要能冲抵盈利方案）
    const taxable15 = totals.profit + adjustment15;
    const taxable30 = totals.profit + adjustment30;
    const tax15 = taxable15 > 0 ? taxable15 * 0.25 : 0;
    const tax30 = taxable30 > 0 ? taxable30 * 0.25 : 0;

    $('vatOutput').textContent = money(vatTotals.output);
    $('vatInput').textContent = money(vatTotals.input);
    $('vatDeemed').textContent = money(vatTotals.deemed);
    $('vatPayable').textContent = money(vatPayable);
    $('ext_roi_15').textContent = money(adjustment15);
    $('taxable_15').textContent = money(taxable15);
    $('tax_15').textContent = money(tax15);
    $('ext_roi_30').textContent = money(adjustment30);
    $('taxable_30').textContent = money(taxable30);
    $('tax_30').textContent = money(tax30);

    // ---------- 按方案组小计 ----------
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
        <td class="text-start">${escapeHtml(g.name)}</td>
        <td class="text-end">${g.count}</td>
        <td class="text-end">${count(g.orderCount)}</td>
        <td class="text-end">¥ ${money(g.revenue)}</td>
        <td class="text-end">¥ ${money(g.totalCost)}</td>
        <td class="text-end ${g.profit >= 0 ? '' : 'neg'}">¥ ${money(g.profit)}</td>
        <td class="text-end">${percentOrDash(g.profit, g.revenue)}</td>
        <td class="text-end">${percentOrDash(g.profit, g.totalCost)}</td>
    </tr>`).join('');
    $('summaryGroupFoot').innerHTML = `<tr>
        <td class="text-start">合计</td>
        <td class="text-end">${plans.length}</td>
        <td class="text-end">${count(totals.orderCount)}</td>
        <td class="text-end">¥ ${money(totals.revenue)}</td>
        <td class="text-end">¥ ${money(totals.totalCost)}</td>
        <td class="text-end ${totals.profit >= 0 ? '' : 'neg'}">¥ ${money(totals.profit)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.revenue)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.totalCost)}</td>
    </tr>`;

    // ---------- 按方案明细 ----------
    $('summaryPlanBody').innerHTML = plans.map((plan) => {
        const n = plan.numbers;
        return `<tr>
            <td class="text-start">${escapeHtml(plan.name)}</td>
            <td class="text-start">${escapeHtml(plan.groupName)}</td>
            <td class="text-end">${count(n.orderCount)}</td>
            <td class="text-end">¥ ${money(n.revenue)}</td>
            <td class="text-end">¥ ${money(n.adCost)}</td>
            <td class="text-end">¥ ${money(n.totalCost)}</td>
            <td class="text-end ${n.profit >= 0 ? '' : 'neg'}">¥ ${money(n.profit)}</td>
            <td class="text-end">${percentOrDash(n.profit, n.revenue)}</td>
            <td class="text-end">${percentOrDash(n.profit, n.totalCost)}</td>
            <td class="text-end">${percentOrDash(n.profit, n.adCost)}</td>
        </tr>`;
    }).join('');
    $('summaryPlanFoot').innerHTML = `<tr>
        <td class="text-start">合计</td>
        <td class="text-start">${plans.length} 个方案</td>
        <td class="text-end">${count(totals.orderCount)}</td>
        <td class="text-end">¥ ${money(totals.revenue)}</td>
        <td class="text-end">¥ ${money(totals.adCost)}</td>
        <td class="text-end">¥ ${money(totals.totalCost)}</td>
        <td class="text-end ${totals.profit >= 0 ? '' : 'neg'}">¥ ${money(totals.profit)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.revenue)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.totalCost)}</td>
        <td class="text-end">${percentOrDash(totals.profit, totals.adCost)}</td>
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

    // 占比单元格：总额占比 + 三段堆叠条 + 三段各自占比（与单方案报告同构）
    const ratioCell = (row) => {
        const base = Number(row.effective) || 0;
        const parts = [row.bef, row.ing, row.aft].map((v) => Math.max(0, Number(v) || 0));
        const segTotal = parts.reduce((sum, v) => sum + v, 0);
        const pct = (v) => (base ? (v / base * 100).toFixed(2) + '%' : '0.00%');
        const segText = parts.map(pct).join(' · ');
        if (!segTotal) {
            return '<td class="rp-cell-split-cell"><div class="rp-cell-main">' + pct(0) + '</div><div class="rp-cell-sub rp-cell-split">' + segText + '</div></td>';
        }
        const segments = parts.map((v) => '<i class="rp-split-seg" style="width:' + (v / segTotal * 100).toFixed(2) + '%"></i>').join('');
        return '<td class="rp-cell-split-cell"><div class="rp-cell-main">' + pct(segTotal) + '</div>' +
            '<div class="rp-cell-sub rp-cell-split"><span class="rp-split-bar">' + segments + '</span>' + segText + '</div></td>';
    };

    const renderDetail = (map, tbodyId, tfootId, options = {}) => {
        const rows = [...map.entries()].map(([name, o]) => ({ name, ...o })).sort((a, b) => b.effective - a.effective);
        const table = document.getElementById(tbodyId)?.closest('table');
        if (table) table.dataset.rows = String(rows.length);
        if (!rows.length) {
            $(tbodyId).innerHTML = '<tr><td class="rp-cell-empty" colspan="5">' + (options.emptyText || '暂无数据') + '</td></tr>';
            $(tfootId).innerHTML = '';
            return;
        }
        const rowTotal = rows.reduce((acc, row) => {
            for (const key of ['effective', 'afterRefund', 'extraTax', 'loss', 'bef', 'ing', 'aft']) acc[key] = (acc[key] || 0) + row[key];
            return acc;
        }, {});
        $(tbodyId).innerHTML = rows.map((row) => `<tr>
            <td class="text-start">${escapeHtml(row.name)}</td>
            <td class="text-end">${money(row.effective)}</td>
            <td class="text-end">${money(row.afterRefund)}</td>
            <td class="text-end rp-cell-money"><div class="rp-cell-main">${money(row.loss)}</div>${options.showExtraTax ? '<div class="rp-cell-sub">含额外缴税 ¥' + money(row.extraTax) + '</div>' : ''}</td>
            ${ratioCell(row)}
        </tr>`).join('');
        $(tfootId).innerHTML = `<tr>
            <td class="text-start">合计</td>
            <td class="text-end">${money(rowTotal.effective)}</td>
            <td class="text-end">${money(rowTotal.afterRefund)}</td>
            <td class="text-end rp-cell-money"><div class="rp-cell-main">${money(rowTotal.loss)}</div>${options.showExtraTax ? '<div class="rp-cell-sub">含额外缴税 ¥' + money(rowTotal.extraTax) + '</div>' : ''}</td>
            ${ratioCell(rowTotal)}
        </tr>`;
    };
    renderDetail(detailMaps.gifts, 'summaryGiftBody', 'summaryGiftFoot', { showExtraTax: true, emptyText: '本批方案没有赠品' });
    renderDetail(detailMaps.goods, 'summaryGoodsBody', 'summaryGoodsFoot', { emptyText: '本批方案没有商品成本' });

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
    renderDetail(expenseMap, 'summaryExpenseBody', 'summaryExpenseFoot');

    // ---------- 成本结构 / 退款损失列表 ----------
    renderCostList('cost', [
        { name: '商品成本', value: costTotals.goods },
        { name: '赠品成本', value: costTotals.gift },
        { name: '推广成本', value: costTotals.advertising },
        { name: '每单支出', value: costTotals.perOrder },
        { name: '比例支出', value: costTotals.mnPerOrder },
        { name: '固定支出', value: costTotals.fixed },
    ]);
    renderCostList('refund', [
        { name: '商品损失', value: refundTotals.goods },
        { name: '赠品损失', value: refundTotals.gift },
        { name: '推广成本', value: refundTotals.advertising },
        { name: '每单支出', value: refundTotals.perOrder },
        { name: '比例支出', value: refundTotals.mnPerOrder },
    ]);
    document.querySelectorAll('#treemap-tabs [data-treemap-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const isRefund = btn.dataset.treemapTab === 'refund';
            document.querySelectorAll('#treemap-tabs [data-treemap-tab]').forEach((b) => {
                const active = b === btn;
                b.classList.toggle('is-active', active);
                b.setAttribute('aria-selected', active ? 'true' : 'false');
                b.tabIndex = active ? 0 : -1;
            });
            document.getElementById('costStructureList')?.classList.toggle('u-hidden', isRefund);
            document.getElementById('refundCostStructureList')?.classList.toggle('u-hidden', !isRefund);
        });
    });

    document.getElementById('summary-loading')?.remove();


    // ---------- 汇总瀑布图（画法与单方案报告一致：成本按金额从高到低，逐级往下扣） ----------
    const wfItems = [];
    const addWfItem = (label, value) => {
        const cost = round4(value);
        if (!cost) return;
        wfItems.push({ label, cost });
    };
    for (const [name, o] of [...detailMaps.goods.entries()].sort((a, b) => b[1].effective - a[1].effective)) addWfItem('商品：' + name, o.effective);
    for (const [name, o] of [...detailMaps.gifts.entries()].sort((a, b) => b[1].effective - a[1].effective)) addWfItem('赠品：' + name, o.effective);
    if (adMerged.size > 0) {
        for (const [name, o] of adMerged.entries()) addWfItem('广告：' + name, o.effective);
    } else {
        addWfItem('广告费', totals.adCost);
    }
    for (const [name, o] of [...detailMaps.perOrder.entries()].sort((a, b) => b[1].effective - a[1].effective)) addWfItem('每单支出：' + name, o.effective);
    for (const [name, o] of [...detailMaps.mnPerOrder.entries()].sort((a, b) => b[1].effective - a[1].effective)) addWfItem('部分订单：' + name, o.effective);
    for (const [name, o] of [...detailMaps.fixed.entries()].sort((a, b) => b[1].effective - a[1].effective)) addWfItem('固定支出：' + name, o.effective);

    wfItems.sort((a, b) => b.cost - a.cost);
    const waterfallData = [{ label: '收入', start: 0, end: totals.revenue, type: 'income' }];
    let wfRunning = totals.revenue;
    wfItems.forEach((item) => {
        waterfallData.push({ label: item.label, start: wfRunning, end: wfRunning - item.cost, type: 'cost' });
        wfRunning -= item.cost;
    });
    waterfallData.push({ label: '利润', start: 0, end: totals.profit, type: totals.profit < 0 ? 'loss' : 'profit' });    showRevenueAndCostWaterfallChart(waterfallData);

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

/** 关键效率仪表：按正负上色，填充比例 = |值| */
function paintGauge(id, percentValue) {
    const el = document.getElementById(id);
    if (!el) return;
    const fill = Math.max(0, Math.min(100, Math.abs(percentValue)));
    const color = percentValue < 0 ? 'var(--rp-data-profit-neg)' : 'var(--rp-data-profit-pos)';
    el.style.background = 'conic-gradient(' + color + ' 0 ' + fill + '%, var(--rp-soft) ' + fill + '% 100%)';
}

/** 效率条：宽度按同一批指标的最大值等比缩放 */
function paintMeter(name, ratio, tone) {
    const meter = document.querySelector('[data-meter="' + name + '"]');
    if (!meter) return;
    const width = Math.min(48, Math.max(2, Math.abs(ratio) * 100 * 0.48));
    meter.style.width = width + '%';
    meter.classList.remove('positive', 'negative', 'refund');
    meter.classList.add(tone);
    if (tone === 'refund') meter.style.background = 'var(--rp-data-refund-mid)';
    else meter.style.removeProperty('background');
}

/** 成本结构 / 退款损失列表（与单方案报告同一套 rp-cost-* 结构） */
function renderCostList(type, items) {
    const container = document.getElementById(type === 'refund' ? 'refundCostStructureList' : 'costStructureList');
    if (!container) return;
    const children = (items || []).filter((item) => Number(item.value || 0) > 0).sort((a, b) => b.value - a.value);
    const total = children.reduce((sum, item) => sum + Number(item.value || 0), 0);
    const max = Math.max(0.0001, ...children.map((item) => Number(item.value || 0)));
    if (!children.length) {
        container.innerHTML = '<div class="rp-cost-empty">暂无数据</div>';
        return;
    }
    container.innerHTML = children.map((item, index) => {
        const value = Number(item.value || 0);
        return '<div class="rp-cost-row">' +
            '<div class="rp-cost-top"><span class="name">' + escapeHtml(item.name) + '</span>' +
            '<span class="val">¥ ' + money(value) + ' · ' + (value / total * 100).toFixed(1) + '%</span></div>' +
            '<div class="rp-cost-track"><i class="' + (index === 0 ? '' : 'gray') + '" style="width:' + Math.max(1, value / max * 100) + '%"></i></div>' +
            '</div>';
    }).join('') + '<div class="rp-cost-foot"><span>合计 ¥ ' + money(total) + '</span><span>' + children.length + ' 项</span></div>';
}


main().catch((error) => {
    console.error('汇总报告初始化失败', error);
    const subtitle = document.getElementById('summarySubtitle');
    if (subtitle) subtitle.textContent = '汇总报告初始化失败：' + (error && error.message ? error.message : error);
    window.ecomplanDebug?.fail('汇总报告初始化失败');
});
