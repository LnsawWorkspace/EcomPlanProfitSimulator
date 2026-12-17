# 工作流 G：汇总报告与方案对比

适用：「把这几个方案汇总一下」「对比两个方案」。
规则：**可跨方案组，不可跨数据空间**；至少 2 个方案。

## 1. 收集 planIds

`state()` 只返回当前激活组的 `plans`。要跨组选方案：

1. `state().data.groups` → 对每个候选组跑 `window.__ec.act({action:'selectGroup', args:{groupId}})`；
2. 每次再 `state()` 拿该组的 `plans[]`；
3. 按用户点名的名称/条件选出目标 plan id。

（工作台里勾选方案的本地状态是按 `workspaceId` 隔离的；直接用 URL 的 `planIds` 等价，不必点复选框。）

所有 planId 必须属于同一个 `workspaceId`。用逗号连接（无空格）：

```
汇总：/page/planReport/planReportSummary.html?workspaceId={w}&planIds={p1,p2,p3}
对比：/page/planReport/planReportCompare.html?workspaceId={w}&planIds={p1,p2,p3}
```

## 2. 汇总报告

```
browser_navigate → 汇总 URL → boot（装 kit + probe）→ window.__ec.summary()
```

`data`：`workspace`、`planCount`、`skippedPlanIds`、`totals`、`rates`、`costStructure`、`refundCostStructure`、`waterfall[]`、`details`、`plans[]`。
`checks`：planCount、利润合计=总计、收入合计=总计、无 skipped。

**全都要说出来的两个口径**：

1. `rates` 是**加权口径**：利润合计 ÷ 收入合计等，不是各方案率的简单平均。
2. **固定支出按各方案分别计入**。多个方案共用同一笔固定费用（例如一个店铺的软件月费）时会重复；汇总利润会偏低。需要准确就提醒用户去重或分拆方案。

- `rates` 是小数：0.1352 = 13.52%。
- `skippedPlanIds` 非空：告诉用户哪几个 id 被跳过（已删除/不属于该空间）。
- `totals` 是元；`totals.validCount` 不是 `validOrderCount`（字段名以返回为准）。

## 3. 方案对比

```
browser_navigate → 对比 URL → boot（装 kit + probe）→ window.__ec.compare()
```

`data`：`workspace`、`baselineId`、`order[]`、`plans[]`、`skippedCount`。

- `baselineId`：基准列（当前 = `planIds` 里的第一个）；`order` 是显示顺序。
- `plans[]` 的率是小数（`profitRate`、`costProfitRate`、`adReturnRate`、`refundRate` 等）。
- 每个 plan：`salePrice`, `orderTarget`, `orderCount`, `validCount`, `revenue`, `totalCost`, `goodsCost`, `giftCost`, `adCost`, `perOrderCost`, `mnPerOrderCost`, `fixedCost`, `adRatio`, `vat*`, `adAdjust15/30`, `taxable15/30`, `cit15/30`, `profit`, `profitAfterTax15/30`。
- 对比只陈述差异；不要为了「谁更好」而拿不同场景、不同周期硬比。先确认它们可比。

## 4. 退出检查

- `summary().ok` / `compare().ok` 均为 true；
- `skippedPlanIds` / `skippedCount` 已处理或如实说明；
- 汇总必须提「加权率」与「固定支出重复」两点。
