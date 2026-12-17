# 工作流 A：从零建一个方案并算出报告

适用：「帮我算一个品」「建个方案试试」「这个售价/退款率下能不能赚」。
入口：工作台。出口：已保存的方案 + 已核验的 `report()` 结果。

## 状态机

```
A0 信息闸门 → A1 读工作台 → A2 选/建方案组 → A3 建方案
→ A4 进参数页 → A5 填参数 → A6 saveParams → A7 params 回读
→ A8 报告页 report → A9 交付
```

任何一步失败 → 按 `error.code` 停在那里，不进入下一状态。
下文「boot」= SKILL.md §0 的装载段（同源 fetch kit → `window.__ec.probe()`）；**每次 browser_navigate 之后都要重新 boot**。

## A0 信息闸门（写任何东西之前）

最少要能回答下面 1–5；**缺 2 项及以上时不要建任何记录**，用一句话列出缺什么，并给「按假设粗算」选项。

| # | 必须知道 | 落点 |
|---|---|---|
| 1 | 哪个 SKU、哪个场景/渠道（同 SKU 不同场景 = 不同方案） | 方案名 / 描述 |
| 2 | 售价、目标付款单量 | `fillParams.salePrice` / `payOrderQuantity` |
| 3 | 商品成本（含税或不含税）与件数 | `addGoods.costIncTax` / `costExcTax` / `quantity` |
| 4 | 三段退款率（售前 / 售中 / 售后） | `fillParams.refund*Per`，单位是 % |
| 5 | 成本/费用是否含票、税率；售价是否含税口径 | `inputRate` / `outputRate` |
| 6 | 推广名称 + ROI（没有推广就不填） | `fillParams.advertising*` |
| 7 | 各类支出、订单比例、来源字段 | `addExpense.*` |
| 8 | 各段回收率（默认值 ≠ 推荐值） | `refund*Rec` |

规则：

- 用户只给一个**总退款率**：全部记入「售后」并在回复里标注；不要三段填同一个数（会变成三倍）。
- 用户没给的回收率/税率/支出：不编。问，或明确按「假设」并写进结果。
- 收入/成本是**不含税口径**；给用户报价时用售价或销售额时不要混淆。
- 支出语义先按 `references/expense-semantics.md` 判断并复述给用户确认，尤其「每单支出 / 部分订单支出 / 固定支出」。

## A1 读工作台

```
browser_navigate → https://ecomplanprofitsimulator.lnsaw.com/page/workbench/workbench.html
boot（装 kit + probe）→ 必须 ok、status='ready'、interfaceOk
window.__ec.state()   → workspaceId / groups / activeGroupId / plans
```

拿到 `workspaceId`、`groups[].id`、`plans[].id`。`state()` 的 `activeGroupId` 可能是 `null`（还没选组）。

## A2 选或建方案组

- 已有目标组：`window.__ec.act({action:'selectGroup', args:{groupId:'…'}})`（或 `groupName`）
- 没有：`act({action:'createGroup', args:{name, description?}})` → 返回 `group.id`，自动选中

验证：`state()` 的 `activeGroupId` 等于目标组 id；`plans` 也换成该组的方案。
若创建失败，看 `error.detail.toasts`（常见「方案组名称已存在」），**不要反复重放**。

## A3 建方案

`act({action:'createPlan', args:{name:'…', description?:'…'}})` → 返回 `plan.id`。
验证：`state().data.plans` 里出现新 id。

拼 URL（所有后续导航都用这个）：

```
https://ecomplanprofitsimulator.lnsaw.com/page/planParams/planParams.html?workspaceId={w}&groupId={g}&planId={p}
```

## A4 进参数页

```
browser_navigate → 参数页 URL
boot → probe 确认 page='planParams'、ids 三件吻合、ready
window.__ec.params() → 新方案应为 {empty:true, saved:false}
```

如果 `E_SITE_ERROR`（页面报方案不存在），回 `state()` 重新确认三件 id。

## A5 填参数

**一次动作一个 `act(...)` 调用**。

1. 扁平字段 → `act({action:'fillParams', args:{fields:{…}}})`。
   字段清单与单位：`references/fields.md`。可只传用户给过的字段，不要补默认值。
2. 商品 `addGoods`（至少 1 条）：
   - 成本与税率：传 `costIncTax` 或 `costExcTax` 之一；`inputRate`/`outputRate` 用 % 数（13 表示 13%）。
   - 不传 `rowIndex` = 新增；传 `rowIndex: 0` = 改第 0 行（DOM 顺序，从 0 起）。
   - 成功条件：返回 `addedRows` 增加（修改时行数不变，rows 回显更新）；不成立就看 `toasts`，不要当成功。
3. 赠品 `addGift`：同商品，多 `subjectType:'销售费用'|'视同销售'`。
4. 支出 `addExpense`：
   - `group:'perOrder'|'mnPerOrder'|'fixed'`
   - `type:'money'|'percent'`；百分比的 `percent` 是百分数点（8 = 8%），且必须给 `base`（来源字段）。
   - `mnPerOrder` 必须给 `orderPer`（>0），并给它自己的 `refundBefPer/IngPer/AftPer`（这套与方案级退款率无关）。
   - 若返回 `E_BAD_BASE`：看 `error.detail.options` 选合法 base，不要猜。
   - 一行都不该在没确认语义时乱加。
5. `act({action:'saveParams', args:{}})` → 等 `data.savedAt` 新值。
6. `window.__ec.params()` 回读并**比对**：
   - `counts.goods >= 1` 且等于你要的条数；你加的行数/比例确实在 `values` 里
   - 关键字段：`salePrice`、`payOrderQuantity`、`refund*Per`（注意是 0–1 小数）、`advertising.roi` 等与输入一致
   - `checks.refundSumMatchesTotal.ok === true`
   - 不一致：不要报成功；把 `error.detail` 或差异告诉用户。

## A6 打开报告

```
browser_navigate → /page/planReport/planReport.html?workspaceId=…&groupId=…&planId=…
boot → window.__ec.report()
```

判读前先看：

- `report().ok === true`
- `data.checks` 五条全部 `ok === true`
- `data.emptyMetrics`：例如未配广告时 `adReturnRate/roi/netRoi` 为 null，这是正常的 `--`，不是 0。
- `data.metrics.profit` 与 `data.metrics.revenue`：如果为 null → 缺参数或没有商品行，回参数页补。
- 要明细（`derived`、`tables`）：`window.__ec.report({detail:'full'})` 或 `{tables:true}`。

解读与回复模板见 `workflows/read-report.md`；下一步调优见 `workflows/graphs-tune.md`。

## 完成标准（退出条件）

1. `params().data.saved === true` 且 `counts` 与预期一致；
2. `report().ok === true` 且五条 `checks` 全 ok；
3. 回复中只报你从 `report()` 读到的数字；没确认的输入作为假设明说。
