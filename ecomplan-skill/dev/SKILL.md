---
name: ecomplan-skill
version: "2.1.0"
description: "「全场景单品推演」网站（https://ecomplanprofitsimulator.lnsaw.com）的唯一操作技能。当用户要做利润推演、单品利润模拟、电商定价试算，建/改方案、填参数、看或解读利润报告，调优方案（把成本利润率或利润率调到目标、找保本点、ROI 调多少不亏），看 6 张敏感性分析图（ROI／售价／单量曲线与售价×单量、ROI×售价、ROI×单量热力图），做方案对比／汇总，维护数据空间／方案组／方案，或提到 ecomplan、利润推演、方案组、数据空间、成本利润率、保本点、推广回报率时使用本技能。"
---

# ecomplan-skill v2.1 · 全场景单品推演

站点：`https://ecomplanprofitsimulator.lnsaw.com`（首页 `https://www.lnsaw.com`）。
本技能的核心是一个**页面内共享内核** `window.__ec`（文件 `runtime/ecomplan.js`）：读写都是确定性操作，结果统一 JSON，再由少量流程规则驱动。

## 0. 加载与调用（每个新页面先做一次）

浏览器导航会清掉页面上的 `window`，所以**每进入一个新页面，先装一次 kit 并立刻跑 `probe`**。在站点内的页面上，用 `browser_evaluate.function`：

```js
async () => {
  const src = await (await fetch('/ecomplan-skill/dist/runtime/ecomplan.js', { cache: 'no-store' })).text();
  (0, eval)(src);                      // 定义 window.__ec
  return await window.__ec.probe();    // 必须 status=ready + interfaceOk=true
}
```

- 路径是**同源相对地址**：页面必须已经在 `ecomplanprofitsimulator.lnsaw.com`。不要用本地文件路径，也不要为了搬运起本地 HTTP 服务。
- 装上后，同一页后续调用都是短函数：

```js
() => window.__ec.state()
() => window.__ec.params()
() => window.__ec.report()
() => window.__ec.report({ fields: ['profit', 'revenue', 'costProfitRate'] })
() => window.__ec.report({ detail: 'full' })
() => window.__ec.graph()
() => window.__ec.graph({ detail: 'full' })
() => window.__ec.scan({ inputs: { 'roi-graph-end': 5.5 } })
() => window.__ec.act({ action: 'fillParams', args: { fields: { salePrice: 100 } } })
```

- `browser_run_code_unsafe` 也可以：`page.evaluate(async () => { /* 上面同一段 */ })`。完整示例见 `references/api.md`。
- 如果某个 harness 不能同源 fetch：把 `runtime/ecomplan.js` 全文作为脚本注入当前页面（页面内会得到 `window.__ec`），再调方法。**不要改 kit 源码**。
- 每次进入新页面后，`probe` 要求：`ok === true`、`data.status === 'ready'`、`data.interfaceOk === true`。不满足先停下按 §6 处理，不要靠猜继续。
- 每个方法返回统一为：
  - 成功：`{ok:true, op, at, data}`
  - 失败：`{ok:false, op, at, error:{code, message, detail}}`
  - **`ok:false` 就停**；按 `error.code` 处理，不要带着疑问继续。
- 不直接改 IndexedDB，不用 DOM 注入伪造状态；写操作走真实控件。
- 写之后必须**回读**（`params()` → 比较关键字段）。toast 只能当辅助证据。
- 不编参数：没给的成本、税率、回收率、退款率，先问用户或标为假设；`--` / `null` 不是 0。
- 删除是不可逆操作：先复述要删哪个（名称 + 方案数），拿到用户明确同意后才执行，并把原样名称填进 `args.confirmName`。
- 用 **Playwright MCP** 浏览器工具（`browser_navigate` / `browser_evaluate` / `browser_tabs`）；CUA 只做视觉核验或 DOM 点击失败时的兜底，**永远不用截图里的数字当最终读数**。

## 1. 单位：三套写法别混

| 读到的位置 | 百分比怎么表示 | 例子 |
|---|---|---|
| `report` 的 `metrics` / `tax`（报告 DOM） | 百分数点 | `-20.15` 就是 -20.15% |
| `params` 的 `values`、`summary.rates`、`compare.plans` | 小数 | `0.1352` 就是 13.52% |
| `graph` 的 `analysis` 里率（以及 `detail:'full'` 的 series） | 小数 | `0.0529` 就是 5.29% |

| 写入位置 | 传什么 | 例子 |
|---|---|---|
| `fillParams` 的退款率/税率、`addGoods` 的 inputRate/outputRate | 百分数点 | 填 13 表示 13% |
| `addExpense` 的 percent / orderPer / 退款率 | 百分数点 | 填 8 表示 8% |
| `params` 读回来的 `inputRate` | 小数 | 0.13 = 13% |

金额单位统一是元。`report` 中 `null` 表示页面显示 `--`（例如没配广告时的 ROI）——不能说成 0。

## 2. 路由

| 用户说 | 读这个流程 |
|---|---|
| 「帮我算一个品」「建个方案试试」 | `workflows/build-plan.md` |
| 「看看报告」「这个数什么意思」 | `workflows/read-report.md` |
| 「ROI 多少不亏」「保本点在哪」「成本利润率调到 20%」 | `workflows/graphs-tune.md` |
| 「看看分析图」「扫一下售价×单量」 | `workflows/graphs-tune.md` |
| 「把勾选的几个方案汇总」「方案对比」 | `workflows/summary-compare.md` |
| 「新建/删 方案组、方案」 | 本文件 §5 的 `__ec.act(...)`（`createGroup` / `createPlan` / `delete*`） |
| 「数据空间管理、方案改名/复制」 | **v2.1.0 未自动化**：只能手工按页面 UI 做，或告诉用户暂不支持；不要假装调用成功 |
| 「有笔费用不知道怎么填」「算哪类支出」 | `references/expense-semantics.md` |
| 「为什么利润是这个数」「公式怎么算的」 | `references/model.md` |

前置判断：流程「读报告 / 看分析图 / 调优」必须先有已保存的方案和报告；用户只给一句需求时，先判断是新建/补参数（`build-plan.md`）还是已有方案。
返回字段与调用示例速查：`references/api.md`。

## 3. 状态机（高层）

```
SITE_ENTRY
  └─ boot+probe → workbench → state → {workspaceId, groups[], activeGroupId, plans[]}
       ├─ 没有组 → act createGroup
       ├─ 没有方案 → act selectGroup → act createPlan
       └─ 有方案 → 拼 URL 进入 planParams / planReport

PLAN_PARAMS
  └─ boot+probe → params (empty | saved)
       → act fillParams / addGoods / addGift / addExpense
       → act saveParams → params 回读比对
       → 拼 URL 进入 planReport

PLAN_REPORT
  └─ boot+probe → report → checks 全部 ok？→ 解读 / 决定是否调优
       → 看图：拼图页 URL → boot+probe → graph
       → 调参：scan（可选）→ 回 PLAN_PARAMS → 保存 → 重新 report
```

状态规则：

- **在任何页面停下来之前，先确认当前页的 `probe.page` 与预期相同**；`E_PAGE_MISMATCH` 表示走错页。
- 页面 URL 的三个 id 用当前 `state` 的 `workspaceId`、`groupId`、`planId` 拼；不要复用上一版方案的 id。
- 写操作失败（`E_WRITE_FAILED` / `E_SAVE_FAILED`）或 `params` 回读与输入不一致 → 不继续、不换口径糊过去；把 `error.detail` 里的 `toasts` / 实际值告诉用户。

## 4. 页面 URL

| 页面 | URL |
|---|---|
| 工作台 | `/page/workbench/workbench.html` |
| 参数页 | `/page/planParams/planParams.html?workspaceId={w}&groupId={g}&planId={p}` |
| 报告页 | `/page/planReport/planReport.html?workspaceId={w}&groupId={g}&planId={p}` |
| 6 张图 | `/page/planReport/planReport<Kind>.html?workspaceId={w}&groupId={g}&planId={p}` |
| 汇总 | `/page/planReport/planReportSummary.html?workspaceId={w}&planIds={p1,p2,...}` |
| 对比 | `/page/planReport/planReportCompare.html?workspaceId={w}&planIds={p1,p2,...}` |

`<Kind>`：`RoiGraph`、`SaleGraph`、`VolumeGraph`、`SaleVolumeGraph`、`RoiSaleGraph`、`RoiVolumeGraph`。

## 5. `window.__ec` 方法

### 只读

| 方法 | 页面 | 返回什么 |
|---|---|---|
| `probe()` | 任意 | interfaceVersion / page / ready / error / data 简表 / graph 简表 / interfaceOk |
| `state()` | 工作台 | workspaceId、workspaces、groups、activeGroupId、plans、urlTemplates |
| `params()` | 参数页 | `empty` 或 `values{sale,refund,goods,gift,expensePerOrder,expenseMNPerOrder,expenseFixed,advertising}` + counts + checks |
| `report(options?)` | 报告页 | 默认 **summary**：17 主指标 + tax 数字 + checks + emptyMetrics；不含 tables/derived |
| `graph(options?)` | 6 张图 | 默认 **summary**：analysis（过零点、盈利区间、极值、切片最优）+ graphSummary；不含原始 graph |
| `summary()` | 汇总页 | totals / rates / costStructure / waterfall / details / plans + checks |
| `compare()` | 对比页 | baselineId / order / plans / skippedCount |

`report(options)` 的 options：

- 不传 / `{detail:'summary'}`：只要 17 个指标（每个含 value/text/id/name/unit）、tax 的 8 个数字、checks、emptyMetrics、profitState。
- `{detail:'full'}` 或 `{tables:true}`：额外给 `tax` 完整对象、`derived`、`tables`（商品/赠品/运营成本）。
- `{fields:['profit','revenue','costProfitRate']}`：只保留这些指标（可与其他 options 同用；未知 key → `E_UNKNOWN_FIELD`）。

`graph(options)` 的 options：

- 默认：`analysis` + `graphSummary{type,xLength,yLength,seriesNames,cellCount}`（**不含** 91 点/360 格的原始数组）。
- `{detail:'full'}`：额外给 `graph`（完整 `x/series` 或 `x/y/cells`）。

### 写操作：`window.__ec.act({action, args})`

| action | args | 说明 |
|---|---|---|
| `selectGroup` | `{groupId}` 或 `{groupName}` | 工作台点击方案组，等 activeGroupId 变化 |
| `createGroup` | `{name, description?}` | 新建并自动选中 |
| `createPlan` | `{name, description?}` | 在当前激活组里新建 |
| `deletePlan` | `{planId, confirmName}` | **需用户明确同意**；confirmName 必须等于方案名 |
| `deleteGroup` | `{confirmName}` | **需用户明确同意**；删的是当前激活组 |
| `closeDialogs` | `{}` | 关闭所有 `.ui-dialog.show` |
| `fillParams` | `{fields:{salePrice,payOrderQuantity,saleMethod,refundBefPer,refundIngPer,refundAftPer,advertisingName,advertisingRoi,advertisingRate,advertisingRefundBefRec,advertisingRefundIngRec,advertisingRefundAftRec}}` | **不会保存**；百分比传百分数点 |
| `addGoods` | `{rowIndex?,name,quantity,costIncTax,costExcTax,inputRate,outputRate,fairValue,purchaseAmount,purchaseQuantity,refundBefRec,refundIngRec,refundAftRec}` | 走弹窗；`rowIndex` 为 DOM 行序（0 起） |
| `addGift` | 同上 + `subjectType`（`销售费用` / `视同销售`） | 同上 |
| `addExpense` | `{group:'perOrder'|'mnPerOrder'|'fixed', rowIndex?, name, type:'money'|'percent', money|percent, inputRate, base, withTax, orderPer, refundBefPer/IngPer/AftPer, refundBefRec/IngRec/AftRec}` | 百分比必须给 `base`；`mnPerOrder` 必须给 `orderPer` |
| `saveParams` | `{}` | 点击保存并等新的 `publishedAt`；之后必须再跑 params |

`fillParams` 直接接受 UI 的 id 也可以（例如 `sale_price`）。`saleMethod` 只接受 `cost` / `fair`。

### `scan(options)`

`window.__ec.scan({ inputs: { 'roi-graph-end': 5.5 }, detail?: 'summary'|'full', maxPoints?: 2000, timeoutMs?: 120000 })`

- `inputs` 只写要改的扫描框；与当前一致 → `unchanged:true`，不点击。
- 自动算点数，>2000 拒绝 `E_SCAN_TOO_LARGE`；点击后回读 `effectiveInputs` 和 `clamped`。
- 返回与 `graph()` 相同的 summary/full 视图（默认不带原始 graph）。
- 扫描是沙盒，不落库；要落库回参数页改并 `saveParams`。

## 6. 错误码（看到就按这个走）

| code | 含义 | 处理 |
|---|---|---|
| `E_NOT_SITE` | 该页没有 `window.__ecomplan` | 导航回站点页；不要对它读数字 |
| `E_PAGE_MISMATCH` | 当前页不是该操作需要的页 | 用 §4 的正确 URL 重新导航 + boot/probe |
| `E_NOT_READY` | 等 `__ecomplan.ready` 超时 | 再等/重载；仍不行读 `probe` 的 `error` 回报 |
| `E_SITE_ERROR` | 页面 `__ecomplan.error` 有值 | 把 siteError 原文报给用户；常是方案/参数不存在或初始化失败 |
| `E_CONTRACT_DRIFT` | 页面缺契约字段/元素 | **停下**：站点已更新，先修契约与 runtime，不要猜 |
| `E_UNKNOWN_FIELD` / `E_ARGS` | 参数名/参数值不对 | 对照 §5 和 references/api.md、fields.md 重试 |
| `E_MODAL_NOT_OPEN` | 点击后弹窗没出现 | 先 `closeDialogs` 再重试一次；仍不行报 `toasts` |
| `E_WRITE_FAILED` | 写后回读不成立 | 看 detail 的 `toasts`/计数；不要重放多次 |
| `E_SAVE_FAILED` | 保存后没有新 publish | 看 toasts（多为校验未通过），修输入后重试一次 |
| `E_CONFIRM_REQUIRED` | 删除缺 confirmName 或名称不匹配 | 先得到用户确认，再填原样名称 |
| `E_UNEXPECTED` | 操作内部异常 | 附 message 给用户；不要假装成功 |

## 7. 必须记住的口径

- 利润 = 收入 − 总成本（**业务利润，不含企业所得税**）。企业所得税参考另列在税务区。
- 利润率 = 利润/收入；成本利润率 = 利润/总成本；推广回报率 = 利润/广告费（无广告则 `--`）。
- **ROI 是输入值**，不是算出来的。
- 「广告费」是**有效成本**，不是投放总额；单广告费 = 售价 ÷ ROI ÷ (1+推广税率)，不是 GMV÷ROI。
- 退款损失按三段（售前/售中/售后）分别算，单量损失各自向上取整；**只给一个总退款率时，全部记到售后并说明**，不要三段填同一个数。
- 站点的 15% / 30% 调增只是**两个展示金额**，不代表适用税率；不要替用户选。
- 完整性：没有商品行 / 售价 / 单量，报告会大面积为 `--`。看 `report().data.emptyMetrics`。
- 详细公式：`references/model.md`；字段字典：`references/fields.md`；支出语义：`references/expense-semantics.md`。

## 8. 给结果的格式

先给结论，再给证据，最后给风险：

1. 一句话结论（赚/亏、金额、率）
2. 关键数字（来自 `report`，注明单位）
3. 依据的 checks / 假设（`emptyMetrics`、未确认的输入）
4. 如果要调优：给出「改哪个参数 → 从多少到多少 → 预计结果」并说明未验证部分

不要把 `report` 的 17 个主指标全部念一遍；只讲和用户问题有关的。

## 9. 维护（开发者）

- 源文件在 `runtime/src/`；`runtime/ecomplan.js` 是 `tools/build.mjs` 生成的**单文件 kit**（`window.__ec`），不要手改。旧的逐 op 文件已合并删除。
- `npm run build` 生成 kit + `runtime/manifest.json`；`npm run verify` 跑静态 + 单元测试；`tests/README.md` 说明线上契约测试。
- 契约在 `contract/site.json`；`interfaceVersion` 对应 `window.__ecomplan.version` 这个**调试接口编号**（当前 `2.1.0`，与技能版本是两码事）。改契约 → 改 `core.js` 的 `REPORT_*` 常量 → 重新 build → 跑 verify。
- 站点只允许改 `page/`；`page/` 外的任何文件都要先向用户请求授权。
