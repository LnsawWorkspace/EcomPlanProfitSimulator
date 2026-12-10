/**
 * 报告页图表数据装配（纯函数：只读 reportData，不碰 DOM；toNumber 仅用于绘图坐标系）
 * 相对路径基准：本文件在 page/planReport/js/report/，引仓库根依赖须四层 ../../../../。
 */

export function getCostStructureData(reportData) {
    if (!reportData) return null;

    const root = {
        name: '总成本',
        value: 0,
        children: []
    };

    if (reportData.modelReportGoodsCost && reportData.modelReportGoodsCost.明细) {
        const goodsCost = {
            name: '商品成本',
            value: reportData.modelReportGoodsCost.商品成本_有效成本.toNumber(),
            children: []
        };

        if (reportData.modelReportGoodsCost.明细) {
            reportData.modelReportGoodsCost.明细.forEach(item => {
                goodsCost.children.push({
                    name: "商品：" + item.商品名称,
                    value: item.商品成本_有效成本.toNumber()
                });
            });
        }

        root.children.push(goodsCost);
        root.value += goodsCost.value;
    }

    if (reportData.modelReportGiftCost && reportData.modelReportGiftCost.明细) {
        const giftCost = {
            name: '赠品成本',
            value: reportData.modelReportGiftCost.赠品成本_有效成本.toNumber(),
            children: []
        };

        if (reportData.modelReportGiftCost.明细) {
            reportData.modelReportGiftCost.明细.forEach(item => {
                giftCost.children.push({
                    name: '赠品：' + item.赠品名称,
                    value: item.赠品成本_有效成本.toNumber()
                });
            });
        }

        root.children.push(giftCost);
        root.value += giftCost.value;
    }

    if (reportData.modelreportEnpensePerOrder && reportData.modelreportEnpensePerOrder.明细) {
        const operatingCost = {
            name: '每单支出',
            value: reportData.modelreportEnpensePerOrder.费用成本_有效成本.toNumber(),
            children: []
        };

        if (reportData.modelreportEnpensePerOrder.明细) {
            reportData.modelreportEnpensePerOrder.明细.forEach(item => {
                operatingCost.children.push({
                    name: item.费用名称,
                    value: item.费用成本_有效成本.toNumber()
                });
            });
        }

        root.children.push(operatingCost);
        root.value += operatingCost.value;
    }

    if (reportData.modelreportEnpenseMNPerOrder && reportData.modelreportEnpenseMNPerOrder.明细) {
        const proportionalCost = {
            name: '比例支出',
            value: reportData.modelreportEnpenseMNPerOrder.费用成本_有效成本.toNumber(),
            children: []
        };

        if (reportData.modelreportEnpenseMNPerOrder.明细) {
            reportData.modelreportEnpenseMNPerOrder.明细.forEach(item => {
                proportionalCost.children.push({
                    name: item.费用名称,
                    value: item.费用成本_有效成本.toNumber()
                });
            });
        }

        root.children.push(proportionalCost);
        root.value += proportionalCost.value;
    }

    if (reportData.modelReportEnpenseFixed) {
        const proportionalCost = {
            name: '固定支出',
            value: reportData.modelReportEnpenseFixed.费用成本.toNumber(),
            children: []
        };

        if (reportData.modelReportEnpenseFixed.明细) {
            reportData.modelReportEnpenseFixed.明细.forEach(item => {
                proportionalCost.children.push({
                    name: item.费用名称,
                    value: item.费用成本.toNumber()
                });
            });
        }

        root.children.push(proportionalCost);
        root.value += proportionalCost.value;
    }

    if (reportData.modelReportAdvertising) {
        const marketingCost = {
            name: '推广成本',
            value: reportData.modelReportAdvertising.广告费用_有效成本.toNumber(),
            children: []
        };

        root.children.push(marketingCost);
        root.value += marketingCost.value;
    }

    return root;
}

export function getRefundCostStructureData(reportData) {
    if (!reportData) return null;

    const root = {
        name: '退款损失',
        value: 0,
        children: []
    };

    if (reportData.modelReportGoodsCost && reportData.modelReportGoodsCost.明细) {
        const goodsCost = {
            name: '商品损失',
            value: reportData.modelReportGoodsCost.商品成本_总退款损失.toNumber(),
            children: []
        };

        if (reportData.modelReportGoodsCost.明细) {
            reportData.modelReportGoodsCost.明细.forEach(item => {
                goodsCost.children.push({
                    name: "商品：" + item.商品名称,
                    value: item.商品成本_总退款损失.toNumber()
                });
            });
        }

        root.children.push(goodsCost);
        root.value += goodsCost.value;
    }

    if (reportData.modelReportGiftCost && reportData.modelReportGiftCost.明细) {
        const giftCost = {
            name: '赠品成本',
            value: reportData.modelReportGiftCost.赠品成本_总退款损失.toNumber(),
            children: []
        };

        if (reportData.modelReportGiftCost.明细) {
            reportData.modelReportGiftCost.明细.forEach(item => {
                giftCost.children.push({
                    name: '赠品：' + item.赠品名称,
                    value: item.赠品成本_总退款损失.toNumber()
                });
            });
        }

        root.children.push(giftCost);
        root.value += giftCost.value;
    }

    if (reportData.modelreportEnpensePerOrder && reportData.modelreportEnpensePerOrder.明细) {
        const operatingCost = {
            name: '每单支出',
            value: reportData.modelreportEnpensePerOrder.费用成本_总退款损失.toNumber(),
            children: []
        };

        if (reportData.modelreportEnpensePerOrder.明细) {
            reportData.modelreportEnpensePerOrder.明细.forEach(item => {
                operatingCost.children.push({
                    name: item.费用名称,
                    value: item.费用成本_总退款损失.toNumber()
                });
            });
        }

        root.children.push(operatingCost);
        root.value += operatingCost.value;
    }

    if (reportData.modelreportEnpenseMNPerOrder && reportData.modelreportEnpenseMNPerOrder.明细) {
        const proportionalCost = {
            name: '比例支出',
            value: reportData.modelreportEnpenseMNPerOrder.费用成本_总退款损失.toNumber(),
            children: []
        };

        if (reportData.modelreportEnpenseMNPerOrder.明细) {
            reportData.modelreportEnpenseMNPerOrder.明细.forEach(item => {
                proportionalCost.children.push({
                    name: item.费用名称,
                    value: item.费用成本_总退款损失.toNumber()
                });
            });
        }

        root.children.push(proportionalCost);
        root.value += proportionalCost.value;
    }

    if (reportData.modelReportAdvertising) {
        const marketingCost = {
            name: '推广成本',
            value: reportData.modelReportAdvertising.广告费用_总退款损失.toNumber(),
            children: []
        };

        root.children.push(marketingCost);
        root.value += marketingCost.value;
    }

    return root;
}

export function getrevenueAndCostWaterfallData(reportData) {
    if (!reportData) return [];
    const data = [];
    const revenue = reportData.modelReportSalesRevenue.收入_退款后.toNumber();
    data.push({ label: '收入', start: 0, end: revenue, type: 'income' });

    // 先收集有金额的成本项，再按金额从高到低排，逐级往下扣（利润永远最后一条）
    const costs = [];
    const addCost = (label, amount) => {
        const value = Number(amount) || 0;
        if (value <= 0) return;
        costs.push({ label, amount: value });
    };
    addCost('商品成本', reportData.modelReportGoodsCost.商品成本_有效成本.toNumber());
    addCost('赠品成本', reportData.modelReportGiftCost.赠品成本_有效成本.toNumber());
    const adName = reportData.modelReportAdvertising?.广告名称;
    if (adName && String(adName).trim()) addCost('广告费', reportData.modelReportAdvertising.广告费用_有效成本.toNumber());
    addCost('每单支出', reportData.modelreportEnpensePerOrder.费用成本_有效成本.toNumber());
    addCost('部分订单支出', reportData.modelreportEnpenseMNPerOrder.费用成本_有效成本.toNumber());
    addCost('固定支出', reportData.modelReportEnpenseFixed.费用成本.toNumber());

    costs.sort((a, b) => b.amount - a.amount);
    let running = revenue;
    costs.forEach((cost) => {
        data.push({ label: cost.label, start: running, end: running - cost.amount, type: 'cost' });
        running -= cost.amount;
    });

    const profit = reportData.modelReportExt.利润.toNumber();
    data.push({ label: '利润', start: 0, end: profit, type: profit < 0 ? 'loss' : 'profit' });
    return data;
}


export function getWaterfallDetailData(reportData) {
    if (!reportData) return [];
    const revenue = reportData.modelReportSalesRevenue.收入_退款后.toNumber();
    const items = [];
    const add = (label, amount) => {
        const value = Number(amount) || 0;
        if (value <= 0) return;
        items.push({ label, amount: value });
    };
    reportData.modelReportGoodsCost.明细.forEach((item) => add('商品 · ' + item.商品名称, item.商品成本_有效成本.toNumber()));
    reportData.modelReportGiftCost.明细.forEach((item) => add('赠品 · ' + item.赠品名称, item.赠品成本_有效成本.toNumber()));
    const adName = reportData.modelReportAdvertising?.广告名称;
    if (adName && String(adName).trim()) add('广告 · ' + adName, reportData.modelReportAdvertising.广告费用_有效成本.toNumber());
    reportData.modelreportEnpensePerOrder.明细.forEach((item) => add('每单支出 · ' + item.费用名称, item.费用成本_有效成本.toNumber()));
    reportData.modelreportEnpenseMNPerOrder.明细.forEach((item) => add('部分订单 · ' + item.费用名称, item.费用成本_有效成本.toNumber()));
    reportData.modelReportEnpenseFixed.明细.forEach((item) => add('固定支出 · ' + item.费用名称, item.费用成本.toNumber()));

    // 明细同样按金额从高到低排，再逐级往下扣
    items.sort((a, b) => b.amount - a.amount);
    const rows = [{ label: '收入', start: 0, end: revenue, type: 'income' }];
    let running = revenue;
    items.forEach((item) => {
        rows.push({ label: item.label, start: running, end: running - item.amount, type: 'cost' });
        running -= item.amount;
    });

    const profit = reportData.modelReportExt.利润.toNumber();
    rows.push({ label: '利润', start: 0, end: profit, type: profit < 0 ? 'loss' : 'profit' });
    return rows;
}
