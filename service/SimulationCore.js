import { Entity_PlanReport } from '../domain/report/Entity_PlanReport.js';
import { Model_Report_SalesRevenue, Model_Report_SalesRevenue_Item } from '../domain/report/Model_Report_SalesRevenue.js';
import { Model_Report_GoodsCost, Model_Report_GoodsCost_Item } from '../domain/report/Model_Report_GoodsCost.js';
import { Model_Report_GiftCost, Model_Report_GiftCost_Item } from '../domain/report/Model_Report_GiftCost.js';
import { Model_Report_Enpense_PerOrder, Model_Report_Enpense_PerOrder_Item } from '../domain/report/Model_Report_Enpense_PerOrder.js';
import { Model_Report_Enpense_MNPerOrder, Model_Report_Enpense_MNPerOrder_Item } from '../domain/report/Model_Report_Enpense_MNPerOrder.js';
import { Model_Report_Enpense_Fixed, Model_Report_Enpense_Fixed_Item } from '../domain/report/Model_Report_Enpense_Fixed.js';
import { Model_Report_Ext } from '../domain/report/Model_Report_Ext.js';

import { Entity_PlanParams } from '../domain/plan/Entity_PlanParams.js';
import Decimal from '../infrastructure/decimal.mjs';
import Percentage from '../infrastructure/Percentage.js';
import Money from '../infrastructure/Money.js';
import Integer from '../infrastructure/Integer.js';
import { Model_PlanParams_Refund } from '../domain/plan/Model_PlanParams_Refund.js';


export class SimulationCore {

    /**
     *
     * @param {Entity_PlanParams} entity
     * @returns {any}
     */
    runSimulation(entity) {
        // console.log('%c  + start Simulation:', "color: green", performance.now());
        entity.modelPlanParamsSale.quantityPattern = 'real';
        const report = new Entity_PlanReport({ id: crypto.randomUUID(), planParams: entity });
        this.#getSalesRevenue(entity, report);
        this.#getGoodsCost(entity, report);
        this.#getGiftCost(entity, report);
        this.#getEnpensePerOrder(entity, report);
        this.#getEnpenseMNPerOrder(entity, report);
        this.#getEnpenseFixed(entity, report);
        this.#getAdvertisingCost(entity, report);
        const refund0Report = this.#run0Refund(entity);
        this.#getExtReport(entity, report);
        // 基于利润的必须在最后计算
        this.#getEnpenseFixed_fromProfit(entity, report);
        //并且重新计算最终的利润
        this.#getExtReport(entity, report, refund0Report);
        // console.log('%c  + end Simulation:', "color: green", performance.now());
        return report;
    }

    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     * @return {boolean}
     */
    #getSalesRevenue_PayOrderQuantity(entity_params, entity_report) {
        const report = entity_report.modelReportSalesRevenue;
        if (entity_params.modelPlanParamsSale.quantityPattern === 'real') {
            report.订单数量_退款前 = entity_params.modelPlanParamsSale.payOrderQuantity;
            report.订单数量_退款后 = report.订单数量_退款前.times(Percentage.ONE_HUNDRED_PERCENT.minus(entity_params.modelPlanParamsRefund.refundTotalPer).value, { rounding: Integer.ROUND_DOWN });
            report.订单数量_售前损失 = report.订单数量_退款前.times(entity_params.modelPlanParamsRefund.refundBefPer.value);
            report.订单数量_售中损失 = report.订单数量_退款前.times(entity_params.modelPlanParamsRefund.refundIngPer.value);
            report.订单数量_售后损失 = report.订单数量_退款前.times(entity_params.modelPlanParamsRefund.refundAftPer.value);
            report.订单数量_原始差额 = report.订单数量_退款前.minus(report.订单数量_退款后).minus(report.订单数量_售前损失.plus(report.订单数量_售中损失).plus(report.订单数量_售后损失));
            report.订单数量_退款后 = report.订单数量_退款后.plus(report.订单数量_原始差额);

            // - 似乎不用像下边这复杂的去算余数，然后分配给各个损失部分。
            // - 实际上，需要调整的很可能不是三个部分的退款损失，而是退款后这一项。
            // - 其他地方都改成直接修正退款后这一项，仅这里保留算余数的方法的记录。方便以后回顾。
            // if (!report.订单数量_原始差额.isNegative()) {
            //     const 余数 = [
            //         { name: '订单数量_售前损失', value: report.订单数量_售前损失.value },
            //         { name: '订单数量_售中损失', value: report.订单数量_售中损失.value },
            //         { name: '订单数量_售后损失', value: report.订单数量_售后损失.value },
            //     ]
            //     const 分配结果 = this.#GF(余数, report.订单数量_原始差额.value);
            //     report.订单数量_售前损失 = new Integer(分配结果['订单数量_售前损失'], { rounding: Integer.ROUND_DOWN });
            //     report.订单数量_售中损失 = new Integer(分配结果['订单数量_售中损失'], { rounding: Integer.ROUND_DOWN });
            //     report.订单数量_售后损失 = new Integer(分配结果['订单数量_售后损失'], { rounding: Integer.ROUND_DOWN });
            // } else {
            //     report.订单数量_售前损失 = new Integer(report.订单数量_售前损失.value, { rounding: Integer.ROUND_DOWN });
            //     report.订单数量_售中损失 = new Integer(report.订单数量_售中损失.value, { rounding: Integer.ROUND_DOWN });
            //     report.订单数量_售后损失 = new Integer(report.订单数量_售后损失.value, { rounding: Integer.ROUND_DOWN });
            //     report.订单数量_退款后 = report.订单数量_退款后.plus(report.订单数量_原始差额);
            // }
        }
        else {
            // 用Money类型代替Integer类型进行计算，实际单位仍然是数量。
            // 似乎没有必要计算小数点的销量。全部用real模式就行。不过也未必。比如单量是1的时候。
            // 不过绝大部分都可以用real模式。
            report.订单数量_退款前 = new Money(entity_params.modelPlanParamsSale.payOrderQuantity, 4);
            report.订单数量_退款后 = report.订单数量_退款前.times(Percentage.ONE_HUNDRED_PERCENT.minus(entity_params.modelPlanParamsRefund.refundTotalPer), 4);
            report.订单数量_售前损失 = report.订单数量_退款前.times(entity_params.modelPlanParamsRefund.refundBefPer, 4)
            report.订单数量_售中损失 = report.订单数量_退款前.times(entity_params.modelPlanParamsRefund.refundIngPer, 4)
            report.订单数量_售后损失 = report.订单数量_退款前.times(entity_params.modelPlanParamsRefund.refundAftPer, 4)
            report.订单数量_原始差额 = report.订单数量_退款前.minus(report.订单数量_退款后).minus(report.订单数量_售前损失.plus(report.订单数量_售中损失).plus(report.订单数量_售后损失), 4);
            report.订单数量_退款后 = report.订单数量_退款后.plus(report.订单数量_原始差额);
        }
    }
    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getSalesRevenue(entity_params, entity_report) {
        // 先算单量
        this.#getSalesRevenue_PayOrderQuantity(entity_params, entity_report);

        const report = entity_report.modelReportSalesRevenue;

        // 判断商品销项税率是否一致，如果一致，则不分配售价，不计算明细。
        const firstOutputRate = entity_params.modelPlanParamsGoods[0].outputRate;
        const 商品税率一致 = entity_params.modelPlanParamsGoods.every(goodsItem => goodsItem.outputRate.equals(firstOutputRate));

        if (商品税率一致) {
            const 商品单售价 = entity_params.modelPlanParamsSale.salePrice;
            // GMV暂时保留，也许之后会重新定义然后使用。
            report.GMV_单 = 商品单售价;
            report.GMV_退款前 = 商品单售价.times(report.订单数量_退款前, 4);
            report.GMV_退款后 = 商品单售价.times(report.订单数量_退款后, 4);
            report.GMV_售前损失 = 商品单售价.times(report.订单数量_售前损失, 4);
            report.GMV_售中损失 = 商品单售价.times(report.订单数量_售中损失, 4);
            report.GMV_售后损失 = 商品单售价.times(report.订单数量_售后损失, 4);
            report.GMV_原始差额 = report.GMV_退款前.minus(report.GMV_退款后).minus(report.GMV_售前损失.plus(report.GMV_售中损失).plus(report.GMV_售后损失), 4);
            report.GMV_退款后 = report.GMV_退款后.plus(report.GMV_原始差额);

            report.销售金额_单 = 商品单售价;
            report.销售金额_退款前 = 商品单售价.times(report.订单数量_退款前, 4);
            report.销售金额_退款后 = 商品单售价.times(report.订单数量_退款后, 4);
            report.销售金额_售前损失 = 商品单售价.times(report.订单数量_售前损失, 4);
            report.销售金额_售中损失 = 商品单售价.times(report.订单数量_售中损失, 4);
            report.销售金额_售后损失 = 商品单售价.times(report.订单数量_售后损失, 4);
            report.销售金额_原始差额 = report.销售金额_退款前.minus(report.销售金额_退款后).minus(report.销售金额_售前损失.plus(report.销售金额_售中损失).plus(report.销售金额_售后损失), 4);
            report.销售金额_退款后 = report.销售金额_退款后.plus(report.销售金额_原始差额);

            const 商品单收入 = 商品单售价.dividedBy(Percentage.ONE_HUNDRED_PERCENT.plus(firstOutputRate), 4);
            report.收入_单 = 商品单收入;
            report.收入_退款前 = 商品单收入.times(report.订单数量_退款前, 4);
            report.收入_退款后 = 商品单收入.times(report.订单数量_退款后, 4);
            report.收入_售前损失 = 商品单收入.times(report.订单数量_售前损失, 4);
            report.收入_售中损失 = 商品单收入.times(report.订单数量_售中损失, 4);
            report.收入_售后损失 = 商品单收入.times(report.订单数量_售后损失, 4);
            report.收入_原始差额 = report.收入_退款前.minus(report.收入_退款后).minus(report.收入_售前损失.plus(report.收入_售中损失).plus(report.收入_售后损失), 4);
            report.收入_退款后 = report.收入_退款后.plus(report.收入_原始差额);
        } else {
            // 多税率分摊分支：单件销售额仍然等于售价，供「每单支出/部分订单支出 基于售价」读取
            report.销售金额_单 = entity_params.modelPlanParamsSale.salePrice;
            // 计算用来分配销售额的商品总成本或总公允价值
            let totalCost = null;
            if (entity_params.modelPlanParamsSale.method === 'cost') {
                totalCost = entity_params.modelPlanParamsGoods.reduce((acc, goodsItem) => {
                    return acc.plus(goodsItem.valueExcTax);
                }, new Money(0, 4));
            } else if (entity_params.modelPlanParamsSale.method === 'fair') {
                totalCost = entity_params.modelPlanParamsGoods.reduce((acc, goodsItem) => {
                    return acc.plus(goodsItem.fairValue);
                }, new Money(0, 4));
            } else {
                throw new Error(`未知的售价分配方法：${entity_params.modelPlanParamsSale.method}`);
            }
            // 根据成本或公允价值比例分配售价
            const 分配后的售价 = [];
            entity_params.modelPlanParamsGoods.forEach((goodsItem) => {
                const 当前商品成本 = entity_params.modelPlanParamsSale.method === 'cost' ? goodsItem.valueExcTax : goodsItem.fairValue;
                const 当前商品成本占比 = new Percentage(当前商品成本.dividedBy(totalCost, 10).value);
                const 当前商品单售价 = entity_params.modelPlanParamsSale.salePrice.times(当前商品成本占比, 4);
                分配后的售价.push({
                    商品名称: goodsItem.name,
                    进项税率: goodsItem.inputRate,
                    销项税率: goodsItem.outputRate,
                    当前商品单售价: 当前商品单售价,
                });
            });
            // 这个地方还真就必须得用余数的方式来分配差额了。将1个大数分成N个小数，小数的和不可能大于1。除非使用了不当的四舍五入。
            // money的舍入方法默认用的是银行家舍入法。也就是四舍六入五成双。理论上能降低一部分误差。但不太确认这里是否需要。
            // 不管怎么样，这里必须得用余数分配法来分配差额。避免分配后的售价总和与预期不符。
            const 售价差 = entity_params.modelPlanParamsSale.salePrice.minus(分配后的售价.reduce((acc, item) => acc.plus(item.当前商品单售价), new Money(0, 8)));
            const 售价余数 = 分配后的售价.map(item => { return { name: item.商品名称, value: item.当前商品单售价.value }; });
            const 售价分配结果 = this.#GF(售价余数, 售价差.value);
            分配后的售价.forEach(item => { item.当前商品单售价 = new Money(售价分配结果[item.商品名称], 8); });

            // 然后按照比例计算单个商品的收入,收入是不含税的，需要/(1+outputRate)
            分配后的售价.forEach((goodsItem) => {
                // - 当前商品单售价和当前商品单收入都是8的精度。至于原因了，大概是因为有好处吧。
                // - 虽然是这样决定的。但我也不知道到底是为什么。
                // - 好像想起来了？比如 100块钱分给3个商品，每个33.33333333，最后一个33.33333334，但这个是在分配销售额的那个地方算的。和这里用8位精度没关系吧？
                // - 生气！自己写都写不明白。算了 反正用8位精度数据没出错就行了。
                const 当前商品单售价 = goodsItem.当前商品单售价
                const 当前商品单收入 = goodsItem.当前商品单售价.dividedBy(Percentage.ONE_HUNDRED_PERCENT.plus(goodsItem.销项税率), 8);
                report.GMV_单 = report.GMV_单.plus(当前商品单售价);
                report.收入_单 = report.收入_单.plus(当前商品单收入);

                const revenueItem = new Model_Report_SalesRevenue_Item();
                revenueItem.商品名称 = goodsItem.商品名称;
                revenueItem.商品税率 = goodsItem.进项税率;
                revenueItem.销项税率 = goodsItem.销项税率;

                revenueItem.GMV_退款前 = 当前商品单售价.times(report.订单数量_退款前, 4);
                revenueItem.GMV_退款后 = 当前商品单售价.times(report.订单数量_退款后, 4);
                revenueItem.GMV_售前损失 = 当前商品单售价.times(report.订单数量_售前损失, 4);
                revenueItem.GMV_售中损失 = 当前商品单售价.times(report.订单数量_售中损失, 4);
                revenueItem.GMV_售后损失 = 当前商品单售价.times(report.订单数量_售后损失, 4);
                revenueItem.GMV_原始差额 = revenueItem.GMV_退款前.minus(revenueItem.GMV_退款后).minus(revenueItem.GMV_售前损失.plus(revenueItem.GMV_售中损失).plus(revenueItem.GMV_售后损失), 4);
                revenueItem.GMV_退款后 = revenueItem.GMV_退款后.plus(revenueItem.GMV_原始差额);

                // - 收入的计算方法到底用什么算比较合适？应该用GMV/(1+outputRate)来计算收入？还是用售价/(1+outputRate)*数量来计算收入？
                // - 结果可能一样但是逻辑上是有区别的。但两种逻辑都不能说错。
                // - 假如给客户开票是1单1单的开票，那么用单收入*数量来计算收入是对的。
                // - 假如给客户开票是汇总开票，那么用GMV来计算收入是对的。
                // - 这就让人很纠结了。
                // - 按理说电商一个订单一个客户，一个订单一个发票。那么用单收入*数量来计算收入应该最合适。
                revenueItem.收入_退款前 = 当前商品单收入.times(report.订单数量_退款前, 4);
                revenueItem.收入_退款后 = 当前商品单收入.times(report.订单数量_退款后, 4);
                revenueItem.收入_售前损失 = 当前商品单收入.times(report.订单数量_售前损失, 4);
                revenueItem.收入_售中损失 = 当前商品单收入.times(report.订单数量_售中损失, 4);
                revenueItem.收入_售后损失 = 当前商品单收入.times(report.订单数量_售后损失, 4);
                revenueItem.收入_原始差额 = revenueItem.收入_退款前.minus(revenueItem.收入_退款后).minus(revenueItem.收入_售前损失.plus(revenueItem.收入_售中损失).plus(revenueItem.收入_售后损失), 4);
                revenueItem.收入_退款后 = revenueItem.收入_退款后.plus(revenueItem.收入_原始差额);

                report.明细.push(revenueItem);

                // - 又开始纠结了。既然是商品销项税率不一致的情况下，必须分配销售额，那么这里的总和不如就直接累计各项更合适。
                // - 因为本来就对不上数的，也没办法对上数。GMV到是可以对上，但收入由于存在税率系数，几乎没法对上数。
                // - 所以 到底是高精度累加，最后四舍五入。还是直接明细累加呢？

                // - 先按照最高精度累加，最后再四舍五入到4位小数，减少计算误差带来的影响。
                report.GMV_退款前 = report.GMV_退款前.plus(当前商品单售价.times(report.订单数量_退款前));
                report.GMV_退款后 = report.GMV_退款后.plus(当前商品单售价.times(report.订单数量_退款后));
                report.GMV_售前损失 = report.GMV_售前损失.plus(当前商品单售价.times(report.订单数量_售前损失));
                report.GMV_售中损失 = report.GMV_售中损失.plus(当前商品单售价.times(report.订单数量_售中损失));
                report.GMV_售后损失 = report.GMV_售后损失.plus(当前商品单售价.times(report.订单数量_售后损失));
                // - 先按照最高精度累加，最后再四舍五入到4位小数，减少计算误差带来的影响。
                report.收入_退款前 = report.收入_退款前.plus(当前商品单收入.times(report.订单数量_退款前));
                report.收入_退款后 = report.收入_退款后.plus(当前商品单收入.times(report.订单数量_退款后));
                report.收入_售前损失 = report.收入_售前损失.plus(当前商品单收入.times(report.订单数量_售前损失));
                report.收入_售中损失 = report.收入_售中损失.plus(当前商品单收入.times(report.订单数量_售中损失));
                report.收入_售后损失 = report.收入_售后损失.plus(当前商品单收入.times(report.订单数量_售后损失));
            });

            // - GMV暂时保留，也许之后会重新定义然后使用。
            report.GMV_退款前 = new Money(report.GMV_退款前.value, 4);
            report.GMV_退款后 = new Money(report.GMV_退款后.value, 4);
            report.GMV_售前损失 = new Money(report.GMV_售前损失.value, 4);
            report.GMV_售中损失 = new Money(report.GMV_售中损失.value, 4);
            report.GMV_售后损失 = new Money(report.GMV_售后损失.value, 4);
            report.GMV_原始差额 = report.GMV_退款前.minus(report.GMV_退款后).minus(report.GMV_售前损失.plus(report.GMV_售中损失).plus(report.GMV_售后损失), 4);
            report.GMV_退款后 = report.GMV_退款后.plus(report.GMV_原始差额);

            report.销售金额_退款前 = new Money(report.GMV_退款前.value, 4);
            report.销售金额_退款后 = new Money(report.GMV_退款后.value, 4);
            report.销售金额_售前损失 = new Money(report.GMV_售前损失.value, 4);
            report.销售金额_售中损失 = new Money(report.GMV_售中损失.value, 4);
            report.销售金额_售后损失 = new Money(report.GMV_售后损失.value, 4);
            report.销售金额_原始差额 = report.销售金额_退款前.minus(report.销售金额_退款后).minus(report.销售金额_售前损失.plus(report.销售金额_售中损失).plus(report.销售金额_售后损失), 4);
            report.销售金额_退款后 = report.销售金额_退款后.plus(report.销售金额_原始差额);

            report.收入_退款前 = new Money(report.收入_退款前.value, 4);
            report.收入_退款后 = new Money(report.收入_退款后.value, 4);
            report.收入_售前损失 = new Money(report.收入_售前损失.value, 4);
            report.收入_售中损失 = new Money(report.收入_售中损失.value, 4);
            report.收入_售后损失 = new Money(report.收入_售后损失.value, 4);
            report.收入_原始差额 = report.收入_退款前.minus(report.收入_退款后).minus(report.收入_售前损失.plus(report.收入_售中损失).plus(report.收入_售后损失), 4);
        }
    }

    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getGoodsCost(entity_params, entity_report) {
        const report = entity_report.modelReportGoodsCost;

        entity_params.modelPlanParamsGoods?.forEach((goodsItem) => {
            const costItem = new Model_Report_GoodsCost_Item();
            costItem.商品名称 = goodsItem.name;
            costItem.商品成本_含税 = goodsItem.valueIncTax;
            costItem.商品成本_不含税 = goodsItem.valueExcTax;
            costItem.进项税率 = goodsItem.inputRate;

            costItem.商品数量_退款前 = entity_report.modelReportSalesRevenue.订单数量_退款前.times(goodsItem.quantity, 4);
            costItem.商品数量_退款后 = entity_report.modelReportSalesRevenue.订单数量_退款后.times(goodsItem.quantity, 4);
            costItem.商品数量_售前损失 = entity_report.modelReportSalesRevenue.订单数量_售前损失.times(goodsItem.quantity, 4);
            costItem.商品数量_售中损失 = entity_report.modelReportSalesRevenue.订单数量_售中损失.times(goodsItem.quantity, 4);
            costItem.商品数量_售后损失 = entity_report.modelReportSalesRevenue.订单数量_售后损失.times(goodsItem.quantity, 4);

            // 这里没办法判断 退款前-退款后 = 售前损失 + 售中损失 + 售后损失 是否成立。因为损失存在系数。

            costItem.商品成本_退款前 = goodsItem.valueExcTax.times(costItem.商品数量_退款前, 4);
            costItem.商品成本_退款后 = goodsItem.valueExcTax.times(costItem.商品数量_退款后, 4);
            // 损失记录在这里的逻辑是，先按照数量计算出损失的数量，再乘以成本和系数。也就是先计算出损失的数量，再计算损失的金额。那么回收率的影响是在商品的价值上而不是数量上。
            costItem.商品成本_售前损失 = goodsItem.valueExcTax.times(costItem.商品数量_售前损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundBefRec).value);
            costItem.商品成本_售中损失 = goodsItem.valueExcTax.times(costItem.商品数量_售中损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundIngRec).value);
            costItem.商品成本_售后损失 = goodsItem.valueExcTax.times(costItem.商品数量_售后损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundAftRec).value);

            report.明细.push(costItem);

            report.商品成本_退款前 = report.商品成本_退款前.plus(costItem.商品成本_退款前);
            report.商品成本_退款后 = report.商品成本_退款后.plus(costItem.商品成本_退款后);
            report.商品成本_售前损失 = report.商品成本_售前损失.plus(costItem.商品成本_售前损失);
            report.商品成本_售中损失 = report.商品成本_售中损失.plus(costItem.商品成本_售中损失);
            report.商品成本_售后损失 = report.商品成本_售后损失.plus(costItem.商品成本_售后损失);
        });
    }

    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getGiftCost(entity_params, entity_report) {
        const report = entity_report.modelReportGiftCost;

        entity_params.modelPlanParamsGift?.forEach((giftItem) => {
            const costItem = new Model_Report_GiftCost_Item();
            costItem.赠品名称 = giftItem.name;
            costItem.赠品成本_含税 = giftItem.valueIncTax;
            costItem.赠品成本_不含税 = giftItem.valueExcTax;
            costItem.进项税率 = giftItem.inputRate;

            costItem.赠品数量_退款前 = entity_report.modelReportSalesRevenue.订单数量_退款前.times(giftItem.quantity, 4);
            costItem.赠品数量_退款后 = entity_report.modelReportSalesRevenue.订单数量_退款后.times(giftItem.quantity, 4);
            costItem.赠品数量_售前损失 = entity_report.modelReportSalesRevenue.订单数量_售前损失.times(giftItem.quantity, 4);
            costItem.赠品数量_售中损失 = entity_report.modelReportSalesRevenue.订单数量_售中损失.times(giftItem.quantity, 4);
            costItem.赠品数量_售后损失 = entity_report.modelReportSalesRevenue.订单数量_售后损失.times(giftItem.quantity, 4);

            // 这里没办法判断 退款前-退款后 = 售前损失 + 售中损失 + 售后损失 是否成立。因为损失存在系数。

            costItem.赠品成本_退款前 = giftItem.valueExcTax.times(costItem.赠品数量_退款前, 4);
            costItem.赠品成本_退款后 = giftItem.valueExcTax.times(costItem.赠品数量_退款后, 4);
            // 损失记录在这里的逻辑是，先按照数量计算出损失的数量，再乘以成本和系数。也就是先计算出损失的数量，再计算损失的金额。那么回收率的影响是在赠品的价值上而不是数量上。
            costItem.赠品成本_售前损失 = giftItem.valueExcTax.times(costItem.赠品数量_售前损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(giftItem.refundBefRec).value);
            costItem.赠品成本_售中损失 = giftItem.valueExcTax.times(costItem.赠品数量_售中损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(giftItem.refundIngRec).value);
            costItem.赠品成本_售后损失 = giftItem.valueExcTax.times(costItem.赠品数量_售后损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(giftItem.refundAftRec).value);

            // 判断是否需要额外缴税
            if (giftItem.subjectType === '视同销售') {
                const 税率 = giftItem.outputRate;
                let 应税金额 = new Money(0, 4);
                if (giftItem.fairValue.greaterThan(应税金额)) {
                    // 理论上退款后的那部分不应该开票，因此不算入到税额中。
                    应税金额 = giftItem.fairValue.times(costItem.赠品数量_退款后, 4).minus(costItem.赠品成本_退款后, 4);
                } else {
                    应税金额 = costItem.赠品成本_退款后.times(0.1, 4);
                }
                costItem.赠品成本_额外收入 = 应税金额;
                costItem.赠品成本_额外缴税 = 应税金额.times(税率, 4);
            }

            report.明细.push(costItem);

            report.赠品成本_退款前 = report.赠品成本_退款前.plus(costItem.赠品成本_退款前);
            report.赠品成本_退款后 = report.赠品成本_退款后.plus(costItem.赠品成本_退款后);
            report.赠品成本_售前损失 = report.赠品成本_售前损失.plus(costItem.赠品成本_售前损失);
            report.赠品成本_售中损失 = report.赠品成本_售中损失.plus(costItem.赠品成本_售中损失);
            report.赠品成本_售后损失 = report.赠品成本_售后损失.plus(costItem.赠品成本_售后损失);
            report.赠品成本_额外缴税 = report.赠品成本_额外缴税.plus(costItem.赠品成本_额外缴税);
        });
    }

    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getEnpensePerOrder(entity_params, entity_report) {
        const report = entity_report.modelreportEnpensePerOrder;

        entity_params.modelPlanParamsExpensePerOrder?.forEach((goodsItem) => {
            const costItem = new Model_Report_Enpense_PerOrder_Item();
            costItem.费用名称 = goodsItem.name;
            costItem.进项税率 = goodsItem.inputRate;

            let value = goodsItem.valueMoney;
            // - 应该独立一个方法用来获取费用的单价的，不过暂时先不改。
            if (goodsItem.valueType !== 'num') {
                if (goodsItem.base === "售价") {
                    if (goodsItem.baseHaveTax) {
                        //基于含税
                        value = entity_report.modelReportSalesRevenue.销售金额_单.times(goodsItem.valuePercentage, 4);
                    } else {
                        //基于不含税
                        value = entity_report.modelReportSalesRevenue.收入_单.times(goodsItem.valuePercentage, 4);
                    }
                }
                // 除了售价会有基于其他的情况么？基于商品成本？基于赠品成本？
                // 实际上 就算是就算是售价，也可用直接要求输入金额。只是用百分比会方便一些，不用调整售价还需要调整这里的百分比而已。
            }

            costItem.费用成本_含税 = value;
            value = value.dividedBy(Percentage.ONE_HUNDRED_PERCENT.plus(goodsItem.inputRate), 4);
            costItem.费用成本_不含税 = value;


            costItem.费用成本_退款前 = value.times(entity_report.modelReportSalesRevenue.订单数量_退款前, 4);
            costItem.费用成本_退款后 = value.times(entity_report.modelReportSalesRevenue.订单数量_退款后, 4);
            costItem.费用成本_售前损失 = value.times(entity_report.modelReportSalesRevenue.订单数量_售前损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundBefRec), 4);
            costItem.费用成本_售中损失 = value.times(entity_report.modelReportSalesRevenue.订单数量_售中损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundIngRec), 4);
            costItem.费用成本_售后损失 = value.times(entity_report.modelReportSalesRevenue.订单数量_售后损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundAftRec), 4);

            report.明细.push(costItem);

            report.费用成本_退款前 = report.费用成本_退款前.plus(costItem.费用成本_退款前);
            report.费用成本_退款后 = report.费用成本_退款后.plus(costItem.费用成本_退款后);
            report.费用成本_售前损失 = report.费用成本_售前损失.plus(costItem.费用成本_售前损失);
            report.费用成本_售中损失 = report.费用成本_售中损失.plus(costItem.费用成本_售中损失);
            report.费用成本_售后损失 = report.费用成本_售后损失.plus(costItem.费用成本_售后损失);
        });
    }
    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getEnpenseMNPerOrder_PayOrderQuantity(entity_params, entity_report) {
        const report = entity_report.modelreportEnpenseMNPerOrder;
        // - 判断使用那一种计算模式模式,大概率只需要在这里判断，其他的地方都一样
        // - 其他地方都是基于订单数量进行计算的，而不是基于退款率。
        // - 可以在做一版基于退款率的看看区别。按理说基于订单数量的更符合实际业务场景。
        // - 部分订单支出的那个项目可能需要额外处理，比如单独计算订单数量和退款率。
        // - 两种模式在大单量的情况下区别可能不是很大。
        entity_params.modelPlanParamsExpenseMNPerOrder?.forEach((goodsItem) => {

            const costItem = new Model_Report_Enpense_MNPerOrder_Item();
            costItem.费用名称 = goodsItem.name;
            costItem.进项税率 = goodsItem.inputRate;

            if (entity_params.modelPlanParamsSale.quantityPattern === 'real') {
                costItem.订单数量_退款前 = entity_params.modelPlanParamsSale.payOrderQuantity.times(goodsItem.orderPer.value, { rounding: Integer.ROUND_UP });
                costItem.订单数量_退款后 = costItem.订单数量_退款前.times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundTotalPer).value, { rounding: Integer.ROUND_DOWN });
                costItem.订单数量_售前损失 = costItem.订单数量_退款前.times(goodsItem.refundBefPer.value);
                costItem.订单数量_售中损失 = costItem.订单数量_退款前.times(goodsItem.refundIngPer.value);
                costItem.订单数量_售后损失 = costItem.订单数量_退款前.times(goodsItem.refundAftPer.value);
                costItem.订单数量_原始差额 = costItem.订单数量_退款前.minus(costItem.订单数量_退款后).minus(costItem.订单数量_售前损失.plus(costItem.订单数量_售中损失).plus(costItem.订单数量_售后损失));
                costItem.订单数量_退款后 = costItem.订单数量_退款后.plus(costItem.订单数量_原始差额);
            }
            else {
                costItem.订单数量_退款前 = new Money(entity_params.modelPlanParamsSale.payOrderQuantity.times(goodsItem.orderPer.value), 4);
                costItem.订单数量_退款后 = costItem.订单数量_退款前.times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundTotalPer), 4);
                costItem.订单数量_售前损失 = costItem.订单数量_退款前.times(goodsItem.refundBefPer, 4)
                costItem.订单数量_售中损失 = costItem.订单数量_退款前.times(goodsItem.refundIngPer, 4)
                costItem.订单数量_售后损失 = costItem.订单数量_退款前.times(goodsItem.refundAftPer, 4)
                costItem.订单数量_原始差额 = costItem.订单数量_退款前.minus(costItem.订单数量_退款后).minus(costItem.订单数量_售前损失.plus(costItem.订单数量_售中损失).plus(costItem.订单数量_售后损失), 4);
                costItem.订单数量_退款后 = costItem.订单数量_退款后.plus(costItem.订单数量_原始差额);
            }

            report.明细.push(costItem);

        });

    }
    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getEnpenseMNPerOrder(entity_params, entity_report) {
        this.#getEnpenseMNPerOrder_PayOrderQuantity(entity_params, entity_report);
        const report = entity_report.modelreportEnpenseMNPerOrder;

        entity_params.modelPlanParamsExpenseMNPerOrder?.forEach((goodsItem) => {

            const costItem = report.明细.find(item => item.费用名称 === goodsItem.name);
            costItem.费用名称 = goodsItem.name;
            costItem.进项税率 = goodsItem.inputRate;

            let value = goodsItem.valueMoney;
            if (goodsItem.valueType !== 'num') {
                if (goodsItem.base === "售价") {
                    if (goodsItem.baseHaveTax) {
                        //基于含税
                        value = entity_report.modelReportSalesRevenue.GMV_单.times(goodsItem.valuePercentage, 4);
                    } else {
                        //基于不含税
                        value = entity_report.modelReportSalesRevenue.收入_单.times(goodsItem.valuePercentage, 4);
                    }
                }
                // 除了售价会有基于其他的情况么？基于商品成本？基于赠品成本？
                // 实际上 就算是就算是售价，也可用直接要求输入金额。只是用百分比会方便一些，不用调整售价还需要调整这里的百分比而已。
            }

            costItem.费用成本_含税 = value;
            value = value.dividedBy(Percentage.ONE_HUNDRED_PERCENT.plus(goodsItem.inputRate), 4);
            costItem.费用成本_不含税 = value;

            costItem.费用成本_退款前 = value.times(costItem.订单数量_退款前, 4);
            costItem.费用成本_退款后 = value.times(costItem.订单数量_退款后, 4);
            costItem.费用成本_售前损失 = value.times(costItem.订单数量_售前损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundBefRec), 4);
            costItem.费用成本_售中损失 = value.times(costItem.订单数量_售中损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundIngRec), 4);
            costItem.费用成本_售后损失 = value.times(costItem.订单数量_售后损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(goodsItem.refundAftRec), 4);

            report.费用成本_退款前 = report.费用成本_退款前.plus(costItem.费用成本_退款前);
            report.费用成本_退款后 = report.费用成本_退款后.plus(costItem.费用成本_退款后);
            report.费用成本_售前损失 = report.费用成本_售前损失.plus(costItem.费用成本_售前损失);
            report.费用成本_售中损失 = report.费用成本_售中损失.plus(costItem.费用成本_售中损失);
            report.费用成本_售后损失 = report.费用成本_售后损失.plus(costItem.费用成本_售后损失);
        });
    }
    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getEnpenseFixed(entity_params, entity_report) {
        const report = entity_report.modelReportEnpenseFixed;
        entity_params.modelPlanParamsExpenseFixed?.forEach((goodsItem) => {
            const costItem = new Model_Report_Enpense_Fixed_Item();
            costItem.费用名称 = goodsItem.name;
            costItem.进项税率 = goodsItem.inputRate;

            let value = goodsItem.valueMoney;
            // - 应该独立一个方法用来获取费用的单价的，不过暂时先不改。
            // 注意！固定支出的，不区分是否含税，因为基于的字段本身就已经有含税和不含税的区别了。
            if (goodsItem.valueType !== 'num') {
                // - 根据定义，付款金额是退款前的金额,本身就是含税的金额
                if (goodsItem.base === "付款金额") {
                    value = entity_report.modelReportSalesRevenue.销售金额_退款前.times(goodsItem.valuePercentage, 4);
                }
                // - 根据定义，销售金额是退款后的金额，对应的是含税的收入
                if (goodsItem.base === "销售金额") {
                    value = entity_report.modelReportSalesRevenue.销售金额_退款后.times(goodsItem.valuePercentage, 4);
                }
                // - 退款后的收入才是真收入，并且收入是不含税的
                if (goodsItem.base === "收入") {
                    value = entity_report.modelReportSalesRevenue.收入_退款后.times(goodsItem.valuePercentage, 4);
                }
            }

            // - 如果是利润的跳过
            if (goodsItem.base !== '利润') {
                costItem.费用成本 = value.dividedBy(Percentage.ONE_HUNDRED_PERCENT.plus(goodsItem.inputRate), 4);

                report.明细.push(costItem);

                report.费用成本 = report.费用成本.plus(costItem.费用成本);
            }

        });
    }
    /**
     * 仅计算基于利润的固定费用
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getEnpenseFixed_fromProfit(entity_params, entity_report) {
        const report = entity_report.modelReportEnpenseFixed;
        entity_params.modelPlanParamsExpenseFixed?.forEach((goodsItem) => {
            const costItem = new Model_Report_Enpense_Fixed_Item();
            costItem.费用名称 = goodsItem.name;
            costItem.进项税率 = goodsItem.inputRate;
            let value = goodsItem.valueMoney;
            // - 应该独立一个方法用来获取费用的单价的，不过暂时先不改。
            // 注意！固定支出的，不区分是否含税，因为基于的字段本身就已经有含税和不含税的区别了。
            if (goodsItem.valueType !== 'num') {
                // - 根据定义，付款金额是退款前的金额,本身就是含税的金额
                if (goodsItem.base === "利润") {
                    value = entity_report.modelReportExt.利润.times(goodsItem.valuePercentage, 4);
                    // - 这个地方就很离谱，利润都是负数了。。还怎么计算了呢？
                    // 如果已经是负数了，那么这项支出，就只能是0了。因为利润已经被其他的成本吃掉了，剩余的利润不足以支付这项费用了。
                    if (value.isNegative()) {
                        // value = value.times(-1);
                        value = new Money(0, 4);
                    }
                }
            }

            // - 如果是利润则计算
            if (goodsItem.base === '利润') {
                costItem.费用成本 = value.dividedBy(Percentage.ONE_HUNDRED_PERCENT.plus(goodsItem.inputRate), 4);

                report.明细.push(costItem);

                report.费用成本 = report.费用成本.plus(costItem.费用成本);
            }
        });
    }
    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getAdvertisingCost(entity_params, entity_report) {
        const report = entity_report.modelReportAdvertising;
        if (entity_params.modelPlanParamsAdvertising === undefined || entity_params.modelPlanParamsAdvertising === null) {
            return;
        }
        if (entity_params.modelPlanParamsAdvertising.name === undefined || entity_params.modelPlanParamsAdvertising.name === null || entity_params.modelPlanParamsAdvertising.name === '') {
            return;
        }
        if (entity_params.modelPlanParamsAdvertising.roi.equals(0)) {
            return;
        }

        // 通过ROI 计算具体的广告费用,按理说应该按照单价*数量比较合适
        // 啊 好像不太合适。广告费。。。。
        // 假如是CPC，比如 平均 100个点击 一个成交
        // 广告费本质上和成交。。除非收费方式是CPS，否则广告费和成交数量没有直接关系
        // 但这里我们为了方便，统一用ROI这种指标来代替ALL的广告方式。方便计算。本质上不会有问题。
        // 主要是 道道是 按照平均一单的广告费*订单数量 还是按照总价/ROI 来计算广告费更合适一些呢？好纠结啊。
        let 单广告费用 = entity_params.modelPlanParamsSale.salePrice.dividedBy(entity_params.modelPlanParamsAdvertising.roi, 16);
        // 这个单广告费用还是含税的呢，需要换成不含税的
        单广告费用 = 单广告费用.dividedBy(Percentage.ONE_HUNDRED_PERCENT.plus(entity_params.modelPlanParamsAdvertising.inputRate), 16);

        report.广告名称 = entity_params.modelPlanParamsAdvertising.name;
        report.广告费用_退款前 = 单广告费用.times(entity_report.modelReportSalesRevenue.订单数量_退款前, 4);
        report.广告费用_退款后 = 单广告费用.times(entity_report.modelReportSalesRevenue.订单数量_退款后, 4);
        // 这里好纠结，到底回收率是*金额还是*数量呢？理论上，广告费本来不会有能回收的部分的。
        // 因为订单数量是integer，并且是向上取整，两种算法是不一样的。
        report.广告费用_售前损失 = 单广告费用.times(entity_report.modelReportSalesRevenue.订单数量_售前损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(entity_params.modelPlanParamsAdvertising.refundBefRec), 4);
        report.广告费用_售中损失 = 单广告费用.times(entity_report.modelReportSalesRevenue.订单数量_售中损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(entity_params.modelPlanParamsAdvertising.refundIngRec), 4);
        report.广告费用_售后损失 = 单广告费用.times(entity_report.modelReportSalesRevenue.订单数量_售后损失, 4).times(Percentage.ONE_HUNDRED_PERCENT.minus(entity_params.modelPlanParamsAdvertising.refundAftRec), 4);
        // // 这俩条好像不太对劲。尤其是退款后好像不能直接这样算。回收率。。。。。。其他地方的回收率的处理也有这个问题么？
        // report.广告费用_原始差额 = report.广告费用_退款前.minus(report.广告费用_退款后).minus(report.广告费用_售前损失.plus(report.广告费用_售中损失).plus(report.广告费用_售后损失), 4);
        // report.广告费用_退款后 = report.广告费用_退款后.plus(report.广告费用_原始差额);
    }
    /**
     * @param {Entity_PlanParams} entity_params
     * @param {Entity_PlanReport} entity_report
     */
    #getExtReport(entity_params, entity_report, entity_report_0refund) {
        const report = entity_report.modelReportExt;
        let 总成本 = new Money(0, 4);
        总成本 = 总成本.plus(entity_report.modelReportGoodsCost.商品成本_有效成本);
        总成本 = 总成本.plus(entity_report.modelReportGiftCost.赠品成本_有效成本);
        总成本 = 总成本.plus(entity_report.modelreportEnpensePerOrder.费用成本_有效成本);
        总成本 = 总成本.plus(entity_report.modelreportEnpenseMNPerOrder.费用成本_有效成本);
        总成本 = 总成本.plus(entity_report.modelReportEnpenseFixed.费用成本);
        总成本 = 总成本.plus(entity_report.modelReportAdvertising.广告费用_有效成本);
        report.总成本 = 总成本;
        report.利润 = entity_report.modelReportSalesRevenue.收入_退款后.minus(总成本, 4);
        const __收入_退款后 = entity_report.modelReportSalesRevenue.收入_退款后;
        // 分母为 0 时不做除法，避免 NaN% / Infinity% 泄漏到页面
        report.利润率 = __收入_退款后.isZero() ? new Percentage(0) : new Percentage(report.利润.dividedBy(__收入_退款后, 8).value);
        report.资本回报率 = 总成本.isZero() ? new Percentage(0) : new Percentage(report.利润.dividedBy(总成本, 8).value);
        if (!entity_report.modelReportAdvertising.广告费用_有效成本.isZero()) {
            report.推广回报率 = new Percentage(report.利润.dividedBy(entity_report.modelReportAdvertising.广告费用_有效成本, 8).value);
        }

        let 总退款损失 = new Money(0, 4);
        总退款损失 = 总退款损失.plus(entity_report.modelReportGoodsCost.商品成本_总退款损失);
        总退款损失 = 总退款损失.plus(entity_report.modelReportGiftCost.赠品成本_总退款损失);
        总退款损失 = 总退款损失.plus(entity_report.modelreportEnpensePerOrder.费用成本_总退款损失);
        总退款损失 = 总退款损失.plus(entity_report.modelreportEnpenseMNPerOrder.费用成本_总退款损失);
        总退款损失 = 总退款损失.plus(entity_report.modelReportAdvertising.广告费用_总退款损失);
        report.因退款造成的成本损失 = 总退款损失;

        if (entity_report_0refund) {
            report.因退款造成的利润损失 = entity_report_0refund.modelReportExt.利润.minus(report.利润, 4);
        }

        // 真正的额外扩展

        // 广告花费占收入的百分比，同时计算纳税调增的金额
        if (entity_report.modelReportAdvertising.广告费用_有效成本.greaterThan(new Money(0, 4))) {
            report.净ROI = entity_report.modelReportSalesRevenue.销售金额_退款后.dividedBy(entity_report.modelReportAdvertising.广告费用_有效成本.times(entity_report.planParams.modelPlanParamsAdvertising.inputRate.plus(Percentage.ONE_HUNDRED_PERCENT), 4), 8);
            report.广告花费占收入百分比 = new Percentage(entity_report.modelReportAdvertising.广告费用_有效成本.dividedBy(entity_report.modelReportSalesRevenue.收入_退款后, 8).value);
            report.广告抵扣上限_15 = entity_report.modelReportSalesRevenue.收入_退款后.times(0.15, 4);
            report.广告抵扣上限_30 = entity_report.modelReportSalesRevenue.收入_退款后.times(0.3, 4);

            report.广告抵扣调增金额_15 = new Money(Math.max(new Money(0, 4), entity_report.modelReportAdvertising.广告费用_有效成本.minus(report.广告抵扣上限_15, 4)), 4);
            report.广告抵扣调增金额_30 = new Money(Math.max(new Money(0, 4), entity_report.modelReportAdvertising.广告费用_有效成本.minus(report.广告抵扣上限_30, 4)), 4);

        } else {
            // 广告费为 0：扩展字段兜底，避免报告页读 undefined 抛错导致整页渲染中断
            report.净ROI = new Money(0, 4);
            report.广告花费占收入百分比 = new Percentage(0, 4);
            report.广告抵扣上限_15 = new Money(0, 4);
            report.广告抵扣上限_30 = new Money(0, 4);
            report.广告抵扣调增金额_15 = new Money(0, 4);
            report.广告抵扣调增金额_30 = new Money(0, 4);
        }


    }


    #GF(items, diff) {
        // - items的格式的 { name: 'xxx', value: Decimal } 的数组
        // - total 是 Decimal

        // - 将items的value 分成整数和小数部分
        const its = items.map(item => {
            return {
                name: item.name,
                value: item.value,
                // integerPart: item.value.floor(), // 整数部分目前没什么用，因为我们直接给value调整就行
                remainder: item.value.minus(item.value.floor())
            };
        });

        // - 然后找到小数部分最大的那个进行调整
        its.sort((a, b) => {
            return b.remainder.minus(a.remainder);
        });

        // - 给小数最大的那个integerPart+diff
        its[0].value = its[0].value.plus(diff);

        // - 最后赋值回去
        const result = {};
        its.forEach(item => {
            result[item.name] = item.value;
        });

        return result;
    }

    #run0Refund(entity) {
        // 这里不能用原始的entity，必须深拷贝一个新的出来
        entity = Entity_PlanParams.parse(entity.toSerializable());
        entity.modelPlanParamsRefund = new Model_PlanParams_Refund({
            id: crypto.randomUUID(),
            refundBefPer: 0,
            refundIngPer: 0,
            refundAftPer: 0,
        });
        // 部分订单支出用的是它自己的一套退款率，与方案级退款率相互独立；
        // 零退款对照里也必须把它清零，否则这部分费用仍带着退款损失，「利润损失」会被低估。
        entity.modelPlanParamsExpenseMNPerOrder?.forEach((item) => {
            item.refundBefPer = 0;
            item.refundIngPer = 0;
            item.refundAftPer = 0;
        });
        // console.log('%c  + start Simulation:', "color: green", performance.now());
        entity.modelPlanParamsSale.quantityPattern = 'real';
        const report = new Entity_PlanReport({ id: crypto.randomUUID(), planParams: entity });
        this.#getSalesRevenue(entity, report);
        this.#getGoodsCost(entity, report);
        this.#getGiftCost(entity, report);
        this.#getEnpensePerOrder(entity, report);
        this.#getEnpenseMNPerOrder(entity, report);
        this.#getEnpenseFixed(entity, report);
        this.#getAdvertisingCost(entity, report);
        this.#getExtReport(entity, report);
        // 基于利润的必须在最后计算
        this.#getEnpenseFixed_fromProfit(entity, report);
        //并且重新计算最终的利润
        this.#getExtReport(entity, report);
        // console.log('%c  + end Simulation:', "color: green", performance.now());
        return report;
    }

    /**
     * 关于退款损失
     *
     * 之前的退款损失是没问题的，现在说的退款损失是另外的一个角度。
     * 一个订单退款了，其损失并不是损失了一些成本（支付了成本但是没有收入）
     * 比如说 退款了 损失了包装费2块钱
     * 实际上 损失的不只是2块钱
     * 因为如果这个订单没有退款，那么这个订单还会产生收入
     *
     * 那么，怎么计算这个损失呢？
     * 收入部分好处理，直接算退款的这部分订单的收入是多少就行
     * 其他的部分怎么处理呢？
     * 实际上，我应该按照退款率是0的算一次，然后得出来一个结果。这个就是最理想的结果
     * 然后用这个结果的利润减去实际的利润，就是损失的利润
     *
     * 损失的利润 = 理想利润 - 实际利润 视为退款损失（利润层面的损失）。
     */

}