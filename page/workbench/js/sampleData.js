/**
 * 示例数据：在当前激活的数据空间里创建「示例方案组」和一组示例方案。
 *
 * 覆盖五类场景：电商 / 零售 / 新零售 / 外卖 / 电商推广。
 * 每个方案都是完整参数（售价、目标单量、商品、退款、每单费用、固定支出、广告），
 * 保存时顺手算好 summary（工作台卡片不用等后台补算）。
 *
 * 幂等：同名方案组已存在就直接返回，不重复添加、也不覆盖用户改动。
 */
import { Entity_PlanGroup } from '../../../domain/Entity_PlanGroup.js';
import { Entity_PlanMeta } from '../../../domain/Entity_PlanMeta.js';
import { Entity_PlanParams } from '../../../domain/plan/Entity_PlanParams.js';
import { Model_PlanParams_Sale } from '../../../domain/plan/Model_PlanParams_Sale.js';
import { Model_PlanParams_Refund } from '../../../domain/plan/Model_PlanParams_Refund.js';
import { Model_PlanParams_Goods } from '../../../domain/plan/Model_PlanParams_Goods.js';
import { Model_PlanParams_Expense_PerOrder } from '../../../domain/plan/Model_PlanParams_Expense_PerOrder.js';
import { Model_PlanParams_Expense_Fixed } from '../../../domain/plan/Model_PlanParams_Expense_Fixed.js';
import { Model_PlanParams_Advertising } from '../../../domain/plan/Model_PlanParams_Advertising.js';
import { Repository_PlanGroup } from '../../../repository/Repository_PlanGroup.js';
import { Repository_PlanMeta } from '../../../repository/Repository_PlanMeta.js';
import { Repository_PlanParams } from '../../../repository/Repository_PlanParams.js';
import { SimulationCore } from '../../../service/SimulationCore.js';
import { buildPlanSummary } from '../../../infrastructure/utils/PlanSummary.js';

export const SAMPLE_GROUP_NAME = '示例方案组';

/** 每单费用都要显式给退款回收率（模型里没有默认值） */
const perOrder = (name, valueMoney, valueType = 'num', extra = {}) => new Model_PlanParams_Expense_PerOrder({
    name,
    valueType,
    valueMoney,
    valuePercentage: 0,
    base: '售价',
    baseHaveTax: true,
    refundBefRec: 0,
    refundIngRec: 0,
    refundAftRec: 0,
    ...extra,
});

const fixed = (name, valueMoney) => new Model_PlanParams_Expense_Fixed({
    name,
    valueType: 'num',
    valueMoney,
    base: '销售金额',
    inputRate: 0.06,
});

/** 五个示例方案：参数按各自行业常见成本结构给，不追求普适正确，够用来演示和试算 */
const SAMPLE_PLANS = [
    {
        name: '电商 · 女装旗舰店',
        description: '淘宝女装：平台广告 + 快递，退款率中等，看卖多少单开始赚钱',
        sale: { salePrice: 129, payOrderQuantity: 1000 },
        refund: { refundBefPer: 0.05, refundIngPer: 0.02, refundAftPer: 0.03 },
        goods: [{ name: '针织衫', purchaseAmount: 45, purchaseQuantity: 1, inputRate: 0.13, outputRate: 0.13, fairValue: 45 }],
        perOrder: [perOrder('快递费', 4.5), perOrder('包装费', 1.2)],
        fixed: [fixed('仓储月租', 2000)],
        ad: { name: '万相台', roi: 4.5 },
    },
    {
        name: '电商推广 · 爆品冲量',
        description: '付费流量为主：ROI 偏低、单量大，适合看广告扛不扛得住',
        sale: { salePrice: 99, payOrderQuantity: 3000 },
        refund: { refundBefPer: 0.06, refundIngPer: 0.03, refundAftPer: 0.02 },
        goods: [{ name: 'T恤', purchaseAmount: 38, purchaseQuantity: 1, inputRate: 0.13, outputRate: 0.13, fairValue: 38 }],
        perOrder: [perOrder('快递费', 3.8), perOrder('包装费', 0.8)],
        fixed: [fixed('仓储月租', 3000)],
        ad: { name: '千川', roi: 3.2 },
    },
    {
        name: '零售 · 社区便利店',
        description: '线下小店：房租和人工是固定支出，没有广告，走量薄利',
        sale: { salePrice: 19.9, payOrderQuantity: 2000 },
        refund: { refundBefPer: 0.01, refundIngPer: 0.01, refundAftPer: 0.01 },
        goods: [{ name: '日用品', purchaseAmount: 8, purchaseQuantity: 1, inputRate: 0.13, outputRate: 0.13, fairValue: 8 }],
        perOrder: [perOrder('包装费', 0.3)],
        fixed: [fixed('门店房租', 8000), fixed('人工工资', 6000)],
        ad: null,
    },
    {
        name: '新零售 · 前置仓生鲜',
        description: '前置仓 + 即时配送：固定仓租高，配送和损耗都要算进去',
        sale: { salePrice: 59.9, payOrderQuantity: 1500 },
        refund: { refundBefPer: 0.08, refundIngPer: 0.04, refundAftPer: 0.03 },
        goods: [{ name: '生鲜套餐', purchaseAmount: 28, purchaseQuantity: 1, inputRate: 0.09, outputRate: 0.09, fairValue: 28 }],
        perOrder: [perOrder('配送费', 4), perOrder('包装费', 1)],
        fixed: [fixed('前置仓租金', 5000)],
        ad: { name: '平台推广', roi: 6 },
    },
    {
        name: '外卖 · 快餐便当',
        description: '外卖平台：抽佣按销售额比例扣，包装和房租是主要成本',
        sale: { salePrice: 28, payOrderQuantity: 5000 },
        refund: { refundBefPer: 0.02, refundIngPer: 0.02, refundAftPer: 0.02 },
        goods: [{ name: '便当', purchaseAmount: 8, purchaseQuantity: 1, inputRate: 0.09, outputRate: 0.09, fairValue: 8 }],
        perOrder: [
            new Model_PlanParams_Expense_PerOrder({
                name: '平台抽佣', valueType: 'per', valueMoney: 0, valuePercentage: 0.2,
                base: '售价', baseHaveTax: true, inputRate: 0.06,
                refundBefRec: 0, refundIngRec: 0, refundAftRec: 0,
            }),
            perOrder('包装费', 0.8),
        ],
        fixed: [fixed('门店租金', 4000)],
        ad: null,
    },
];

/**
 * 在当前数据空间添加示例方案组和示例方案
 * @param {string} workspaceId 当前激活的数据空间 id
 * @returns {Promise<{created:boolean, groupId:string, plansAdded:number}>}
 */
export async function addSampleData(workspaceId) {
    if (!workspaceId) throw new Error('未找到当前数据空间');

    const repositoryGroup = new Repository_PlanGroup(workspaceId);
    await repositoryGroup.initDatabase();
    const repositoryMeta = new Repository_PlanMeta(workspaceId);
    await repositoryMeta.initDatabase();
    const repositoryParams = new Repository_PlanParams(workspaceId);
    await repositoryParams.initDatabase();

    const groups = (await repositoryGroup.getAllPlanGroups()) || [];
    const existing = groups.find((group) => group.name === SAMPLE_GROUP_NAME);
    if (existing) {
        return { created: false, groupId: existing.id, plansAdded: 0 };
    }

    const group = new Entity_PlanGroup({
        id: crypto.randomUUID(),
        name: SAMPLE_GROUP_NAME,
        description: '示例数据：电商 / 零售 / 新零售 / 外卖 / 电商推广，可直接改参数试算',
        planCount: 0,
    });
    await repositoryGroup.savePlanGroup(group);

    const core = new SimulationCore();
    let added = 0;
    for (const spec of SAMPLE_PLANS) {
        const planMeta = new Entity_PlanMeta({
            id: crypto.randomUUID(),
            groupId: group.id,
            name: spec.name,
            description: spec.description,
            enabled: true,
        });

        const params = new Entity_PlanParams({ id: planMeta.id });
        params.modelPlanParamsSale = new Model_PlanParams_Sale({
            salePrice: spec.sale.salePrice,
            payOrderQuantity: spec.sale.payOrderQuantity,
            method: 'cost',
        });
        params.modelPlanParamsRefund = new Model_PlanParams_Refund(spec.refund);
        params.modelPlanParamsGoods = spec.goods.map((goods) => new Model_PlanParams_Goods({ ...goods, quantity: 1 }));
        params.modelPlanParamsGift = [];
        params.modelPlanParamsExpensePerOrder = spec.perOrder;
        params.modelPlanParamsExpenseMNPerOrder = [];
        params.modelPlanParamsExpenseFixed = spec.fixed;
        params.modelPlanParamsAdvertising = spec.ad
            ? new Model_PlanParams_Advertising({ ...spec.ad, inputRate: 0.06 })
            : null;

        await repositoryParams.savePlanParams(params);

        try {
            planMeta.summary = buildPlanSummary(core.runSimulation(params));
        } catch (error) {
            // 摘要算不出来不影响方案本身，工作台会走后补算
            console.warn('示例方案摘要计算失败：' + spec.name, error);
        }
        await repositoryMeta.savePlanMeta(planMeta);
        added++;
    }

    group.planCount = added;
    await repositoryGroup.savePlanGroup(group);

    return { created: true, groupId: group.id, plansAdded: added };
}
