# 工作流 B：读报告并讲清楚

适用：「看看这个方案的报告」「这个数什么意思」「为什么利润是这个数」。
页面：`/page/planReport/planReport.html?workspaceId=…&groupId=…&planId=…`。

## 执行

```
browser_navigate → 报告页 URL
boot（装 kit + probe）→ status='ready'、page='planReport'、interfaceOk
window.__ec.report()  → 只要 ok:true 就用它的 data（默认 summary）
```

`report()` 已经把页面上的数读成稳定 JSON，**不要再自己 `document.querySelector` 拼数**。
默认 summary 含 17 个指标、tax 数字、checks、emptyMetrics；要 `derived`、`tables` 时再调 `report({detail:'full'})` 或 `report({tables:true})`。

## 先做三项检查

1. `data.checks` 五条全 `ok:true`：
   - 利润 = 收入 − 总成本
   - 收入 = 销售额 − 销项税
   - 应纳增值税 = 销项税 − 进项税 + 视同销售补税
   - 利润率 = 利润 / 收入
   - 成本利润率 = 利润 / 总成本
   （均为页面四舍五入后的容差比较；任一 false 就停下排查，不是小误差。）
2. `data.emptyMetrics`：列出的 key 是 `--`（`value:null`）。**读作「无数据/未配置」，不能读作 0**。
   - 最常出现的组合：没配广告 → `adReturnRate`、`roi`、`netRoi` 为 null。这是站点的正常表现。
3. `data.profitState`：站点自己的状态字（如「盈利」「亏损」）；与数字矛盾时以 `metrics.profit` 为准并报异常。

## 字段速查（主指标 17 个）

| key | 页面名 | 单位/口径 |
|---|---|---|
| `orderCount` | 付款单量 | 单 |
| `validOrderCount` | 有效单量 | 单；已扣三段退款 |
| `gmv` | 付款金额 | 元；含税 |
| `saleAmount` | 销售额（含税） | 元；已扣退款 |
| `revenue` | 收入 | 元；不含税 |
| `adCost` | 广告费 | 元；有效成本，不是投放总额 |
| `totalCost` | 总成本 | 元；六项有效成本合计 |
| `profit` | 利润 | 元；收入 − 总成本；**税前业务利润** |
| `adReturnRate` | 推广回报率 | 百分数点；利润 ÷ 广告费；无广告则 null |
| `costProfitRate` | 成本利润率 | 百分数点；利润 ÷ 总成本 |
| `profitRate` | 利润率 | 百分数点；利润 ÷ 收入 |
| `refundCost` | 成本损失 | 元；**不含固定支出**的退款损失 |
| `refundProfit` | 利润损失 | 元；零退款重算的利润 − 实际利润 |
| `roi` | ROI（输入值） | 直接是填的 ROI，不是算出来的 |
| `netRoi` | 净 ROI | 销售额 ÷ (广告费 × (1+推广税率))；无广告为 null |
| `taxAdd15` | 15% 口径调增 | 元；max(0, 广告费 − 收入×15%) |
| `taxAdd30` | 30% 口径调增 | 元；max(0, 广告费 − 收入×30%) |

税务相关在 `data.tax`：`vatOutput` 销项税、`vatInput` 进项税、`vatDeemed` 视同销售补税、`vatPayable` 应纳增值税、`taxable15/30`、`incomeTax15/30` 所得税参考。**利润不扣企业所得税**；这些只是参考区。

## 解读：先三率，再绝对值，再结构

1. **两个利润视角**：`profitRate`（每 1 元收入赚多少）与 `costProfitRate`（每 1 元成本赚多少）。两者分母不同，不能互换。
2. **推广视角**：`adReturnRate` 是利润相对广告费的回报；`roi` 是输入值，不要把两者混为一谈；`netRoi` 是另一个口径。
3. **绝对值**：`profit` 亏损多少、`refundCost` / `refundProfit` 多少。
4. **结构**：用 `report({detail:'full'})` 读 `tables.expense` 的汇总行（或看页面上的成本结构/瀑布图）让用户看到「钱花在哪」。
5. **税务**：只有用户问才展开；不要把 15%/30% 说成「适用税率」或替用户选。

禁止的判断：

- 没有普适的「多少算健康」；不编行业基准。
- 不把「ROI 高」直接说成「投放少」而不给公式——ROI 高 → 广告费低，方向别反。
- 不把 `adCost` 说成「投放总额」；不把 ROI 说成从报告算出来的。
- 不把税务参考当利润的组成部分。

## 回复模板（五段，可按需压缩）

1. **结论**：一句话（赚/亏 + 金额 + 两个率）
2. **硬约束**：这次数字依赖的输入（尤其你假设/没确认的）
3. **结构**：最痛或最大的一块（从表/瀑布图读取）
4. **一个可执行动作**：若要调优，给「改哪个参数 → 从 A 到 B → 预计到多少」并说明是「从图插值/需重算」
5. **提醒**：`emptyMetrics` 里的 null、回收率/税率口径、未确认项

## 深引用

- 公式与舍入：`references/model.md`
- 参数 -> 成本语义：`references/expense-semantics.md`
- 调优与图：`workflows/graphs-tune.md`
