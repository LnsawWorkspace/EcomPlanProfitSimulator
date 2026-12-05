---
name: ecomplan-skill
version: "2.0.0"
description: "「全场景单品推演」网站（https://ecomplanprofitsimulator.lnsaw.com）的唯一操作技能。当用户要做利润推演、单品利润模拟、电商定价试算，建/改方案、填参数、看或解读利润报告，调优方案（把成本利润率或利润率调到目标、找保本点、ROI 调多少不亏），看 6 张敏感性分析图（ROI／售价／单量曲线与售价×单量、ROI×售价、ROI×单量热力图），维护数据空间／方案组／方案，或提到 ecomplan、利润推演、方案组、数据空间、成本利润率、保本点、推广回报率时使用本技能。"
---

# ecomplan-skill · 全场景单品推演

**做的事**：替用户在网站上搭方案、填参数、算报告、读分析图，并把「这个品赚不赚钱」讲清楚。
**不做的事**：不替用户判断市场（掉不掉量、客户能不能接受涨价），不编数字，不改站点源码。

**站点根地址**：`https://ecomplanprofitsimulator.lnsaw.com`（下文所有页面路径都拼在它后面，**不要用相对路径导航**）。

## 0. 先决条件

- 纯前端 + IndexedDB，没有后端 API；数据存在浏览器 profile 里。用**可见浏览器**，别用无头/无痕/隔离 profile。
- 只用 **Playwright MCP 浏览器工具**：`browser_navigate` / `browser_click` / `browser_type` / `browser_evaluate` / `browser_snapshot` / `browser_tabs`。
  **不要**自己启浏览器、不要连调试端口、不要写脚本驱动页面。
- `ops/*.js` 是「整段函数」，用 `browser_evaluate` 执行前先打开对应页面。
- 弹窗/校验是页面内 **toast + Bootstrap 模态框**（没有原生 alert；唯一 alert 是「页面初始化失败，请刷新重试」）。

**开工第一步先探版本**：在目标页跑一次 `ops/read-page.js`。
- 返回 `hasInterface: true` → 新版本站点（2026-12 改造后），可直接用 `window.__ecomplan` 的 `ready/data/graph`。
- 返回 `hasInterface: false` → 旧版本站点，按「版本兼容」用 DOM/IndexedDB 路径，并注意下表里的旧版行为。

## 0.1 版本兼容（新旧站点差异，照此判断行为）

| 能力 | 新版本（改造后） | 旧版本（当前线上） |
|---|---|---|
| `window.__ecomplan` | 有（ready/data/graph/error） | 无 |
| 3 张热力图容器 id | 各自独立：`saleVolume-` / `roiSale-` / `roiVolume-` | 都叫 `saleAndVolume-graph-container` |
| 指标名 | **成本利润率** | 资本回报率 |
| 收入明细卡 | 已移除（恒空卡） | 存在但隐藏、永远空 |
| 成本结构第 5 节点 | 固定支出 | 重名「比例支出」 |
| 广告费=0 | 显示 `--`，正常出图出表 | 整页渲染中断（半填页） |
| 百分比支出没选来源字段 | 保存时拦下并提示 | 静默算 0 |
| 保存并查看报告 | 等落库后再开报告页 | 不等，可能读到旧参数 |
| 删除表格行 | 无异常 | 抛未捕获 TypeError（行已删） |
| 采购金额/数量 | 持久化并参与成本 | 不持久化（保存写死 0） |
| 赠品销项税率留空 | 回落进项税率 | 固定回落 13% |
| 报告 `&format=json` / 工作台「导出数据」 | 有 | 无 |
| 方案卡片 `data-plan-id` | 有 | 无 |

## 1. 铁律

1. **数字只从页面读**：报告读 DOM（或 `__ecomplan`），图表读 `getOption()`/`__ecomplan.graph`。禁止估算、禁止拿上一版方案的数字。
2. **写操作走真实 UI**：建组/建方案/加行/改参数都通过页面控件；不直接改 IndexedDB。
3. **删除必须先确认（高危）**：删数据空间/方案组/方案，先复述「要删哪个、不可逆」，得到明确同意才点。
   - **删数据空间最高危**：删的是整个 IndexedDB 库。新版本先让用户点「导出数据」留备份；**旧版本没有导出功能**，要如实告知「删了无法还原」。
   - 站点**不级联删参数**：删组/删方案会留孤儿参数，别删了再建同名。
4. **不编参数**：用户没给的成本、税率、回收率、退款率，一律问用户；留空 > 编数。
5. **空值按 0 计，必须声明**：站点把留空当 0。若结论里用到了任何按 0/默认值计入的项，必须在结论里列明（例：「运费/退款率按 0，利润偏乐观」）；**缺项多时不许单独报一个利润数**（见流程 A 的信息闸门）。
6. **保存成功 ≠ 保存正确**：旧版会静默跳过非法行；保存后必须 `ops/read-params.js` 回读复核行数与字段。
7. **先语义后数字**：站点只是计算器，不校验业务。看到一笔支出，先按名称推断语义并**把判断说出来让用户确认**，再填数（`references/expense-semantics.md`）。名称模糊必须问。
8. **失败要说清**：读不到就说读不到、算不出就说缺什么；不要用「应该」「大概」。

## 2. 路由表

| 用户说 | 走这条 | 读 |
|---|---|---|
| 「帮我算一个品」「建个方案试试」 | 流程 A | `references/params.md` + `business-rules.md` |
| 「看看这个方案的报告」「这个数什么意思」 | 流程 B | `references/report.md` |
| 「ROI 多少不亏」「保本点在哪」「成本利润率调到 20%」 | 流程 C | `references/tune.md` + `graphs.md` |
| 「看看分析图」「扫一下售价×单量」 | 流程 D | `references/graphs.md` |
| 「这个品能不能做」「帮我分析一下」 | 流程 E | `references/diagnose.md` |
| 「新建/改/删 数据空间、方案组、方案」 | 流程 F | `references/params.md` §2 |
| 「有笔费用不知道怎么填」「算哪类支出」 | 先语义判断再动参数页 | `references/expense-semantics.md` + `checklists/<平台>.md` |
| 「为什么利润是这个数」「公式怎么算的」 | 口径查询 | `references/business-rules.md` |
| 「ROI 和平台后台对不上」「回收率是什么」 | 概念查询 | `references/qa.md` |

**前置条件**：流程 B/C/E 都需要**已有方案和报告**；用户只给了一句需求时，先判断是「要新建/补参数（流程 A）」还是「已有方案（B/C/E）」，不要对着空数据讲报告。

## 3. 流程 A：从零算一个品

**第 0 步：信息闸门（在动任何写操作之前）**

先清点这些信息，缺 2 项以上 → **先不建任何记录**，用文字告诉用户「算这个需要哪几项、现在缺哪些」，并给一个「按假设先粗算」的选项。

1. **哪个 SKU + 哪个场景/渠道**（日常自然 / 日常推广 / 聚划算 / 双11…）。同 SKU 不同场景**各建一个方案**。
2. 售价、目标单量（=**付款单量目标**，周期用户自己定）、商品含税成本（+件数）。
3. 三段退款率（售前=发货前 / 售中=在途 / 售后=签收后）；**用户只给一个总退款率时：宁可全部记在售后并标注，也不要三段填同一个数**（三段同值=总退款率翻三倍）。
4. 商品成本**含不含票**（含票按 13% 拆；无票按 0% 进项）。
5. 推广名称与 ROI（有推广才填）。
6. 各类支出（先走 `expense-semantics.md` 语义判断）、逐项税率（13/9/6/0）。
7. 各项回收率（默认值≠推荐值）。

**执行步骤**

```
1. browser_navigate  https://ecomplanprofitsimulator.lnsaw.com/page/workbench/workbench.html
2. browser_evaluate  ops/read-state.js      → 当前数据空间/组/方案（拿 workspaceId/groupId/planId）
3. 需要新组：click #create-group-btn → #group-name-input → #save-group-btn
4. 选组：click .group-item[data-group-id="…"]（等 #active-group-name 变成组名）
5. 建方案：click #create-plan-btn → #plan-name-input → #save-plan-btn
6. 进参数页：click 该 .plan-item 内 .plan-to-params-btn（新标签；用 browser_tabs 切过去；
   也可以从参数页 URL 直接读三个 id：workspaceId/groupId/planId）
7. 填参数：
   - 扁平字段（售价/单量/退款率/推广）→ ops/fill-params.js（改脚本里的 CONFIG 再执行）
   - 商品 → ops/add-goods.js（至少 1 条；脚本会核对"行数真的增加了"）
   - 各类支出 → 先语义判断并确认，再 ops/add-expense.js 一条一条加（脚本会校验比例/来源字段）
   - 只改一两个字段时：直接 browser_type 打 `#sale_price` 等 id，再点保存
8. 保存：click #savePlanParams，等 toast「方案参数保存成功！」
9. 复核：ops/read-params.js（行数、字段、被跳过的行）
10. 看报告（二选一）：
    - 回工作台点该方案卡的 .plan-view-btn（title「查看报告」）
    - 或直接打开 https://…/page/planReport/planReport.html?workspaceId=…&groupId=…&planId=…
11. 读报告：ops/read-report.js → 按流程 B 讲给用户
```

**最小可算集合**：售价 > 0、单量正整数、至少 1 条商品行。

## 4. 流程 B：读并解读报告

```
browser_evaluate ops/read-report.js
```

判读顺序：`pageReady=false` 或大量 `--` 先排查 → **三个率**（推广回报率 → 成本利润率 → 利润率）→ 绝对数（利润/收入/成本损失/利润损失）→ 结构（钱花在哪）→ 税务参考（广告占比、15/30 调增、补税参考小字）→ 讲「三率 + 最痛一块 + 一个动作」。

**禁用句式**：「ROI 卡是算出来的」（错，是输入值）、「广告费就是投放额」（错，是有效成本）、「这个率偏低/健康」（没有普适标准）。

## 5. 流程 C：调优到目标

```
1. 先读报告（ops/read-report.js）定位病灶（哪一块占比最大）
2. 选 1 个杠杆；用图算出目标值：
   - 要「成本利润率 ≥ X%」→ ops/read-graph.js 返回的「成本利润率」序列里插值找刻度（别拿二维热力图算率，热力图只有整数利润）
   - 要「不亏」→ 利润序列过零点
   - 要二维组合 → 热力图看利润>0 区域
3. 回参数页改参（fill-params.js / add-expense.js 的 rowIndex）→ 保存 → 重开报告 → 核对
4. 讲清「改了什么、从多少到多少、结果如何、还剩什么风险」
```

- 一次只动一类参数；改完立即复核。
- 保本点是**下限**：建议留 5~10% 余量再算。
- ROI 越高广告费越低；**不要说"下调 ROI 提高利润"**（方向反了）。

## 6. 流程 D：读图与扫描

- 6 张图各自新开标签页：`#viewRoiGraphButton` / `#viewSaleGraphButton` / `#viewVolumeGraphButton` / `#viewSaleVolumeGraphButton` / `#viewRoiSaleGraphButton` / `#viewRoiVolumeGraphButton`。
- 读：`ops/read-graph.js`（按 URL 判图、轮询到算完、返回全量 series + 过零点/极值/交点）。
- 扫描：`ops/scan-graph.js`（改区间重算；2000 点安全阀；点击后会回读被站点 clamp 的值）。
- **页面不算保本点**，保本点/盈利区间/极值由脚本算。
- 热力图容器：新版各自独立（`saleVolume-` / `roiSale-` / `roiVolume-`），旧版共用 `saleAndVolume-graph-container`；脚本两版都认。
- 详见 `references/graphs.md`。

## 7. 流程 E：给结论（五段式）

见 `references/diagnose.md`：**结论 → 硬约束 → 弹性排序 → 可执行方案 → 提醒**。
前提：参数要够（至少售价/单量/商品成本/退款率），否则先说明缺什么、不硬下结论。

## 8. ops 速查

| 脚本 | 页面 | 作用 |
|---|---|---|
| `ops/read-page.js` | 任意 | **先跑**：读 `window.__ecomplan` + DOM 扁平指标；旧版返回降级提示 |
| `ops/read-state.js` | 工作台 | 数据空间/方案组/方案（含 ID；激活组按 `.group-active`） |
| `ops/read-params.js` | 参数页 | 已保存参数 + 5 张表的行 |
| `ops/fill-params.js` | 参数页 | 批量填扁平字段（改 CONFIG） |
| `ops/add-goods.js` | 参数页 | 新增/修改一条商品（核对行数） |
| `ops/add-expense.js` | 参数页 | 三类支出通用（校验来源字段/订单比例） |
| `ops/read-report.js` | 报告页 | 18 指标 + 明细表 + 图表 + 补税参考（自动等算完） |
| `ops/read-graph.js` | 图页 | 全量 series + 过零点/增长率最高点/广告费交点 |
| `ops/scan-graph.js` | 图页 | 改区间重算，返回网格/序列 |

**`__ecomplan.data` 是嵌套 DTO**（金额/比率是 `{value,precision,options}`），不是扁平数字；扁平数字用 `read-page.js` 的 `flatMetrics` 或 `read-report.js`。

**什么时候不用脚本**：单字段改动、单次点击、看状态 → 直接 `browser_click`/`browser_type`/`browser_snapshot`。

## 9. 常见翻车与处置

| 现象 | 处置 |
|---|---|
| 导航报 `ERR_NAME_NOT_RESOLVED` | 路径没带域名；用完整 `https://ecomplanprofitsimulator.lnsaw.com/...` |
| 站点更新后仍是旧行为 | 浏览器缓存了旧资源；先强制刷新（Ctrl+F5 / `Network.setCacheDisabled`）再判断版本 |
| 保存/查看报告点不动 | 有模态框残留（`.modal.show`）遮罩；先关掉所有模态框再点按钮 |
| 点击没反应 / 下条命令报错 | 先 `browser_snapshot` 看是否有模态框遮罩或 toast；必要时 `browser_handle_dialog` |
| 参数页整页「方案不存在，或已被移除。」 | URL 三参数缺失/不存在；回工作台点按钮进，别拼错 ID |
| 报告页 `--` 很多 | 没商品行 / 没配推广 / 旧版半填页；按版本兼容表判断 |
| 报告页卡半填、图表全无 | 旧版 bug（广告费=0）；改 ROI 后重开；新版已修 |
| 保存后行数不对 | 看 toasts 是否「跳过…行」；旧版这行不报错 |
| 删行后页面报错 | 旧版 TypeError 但行已删；新版已修 |
| 改了输入框图没变 | 图页固定变量输入框会覆盖方案参数（沙盒，不落库）；必要时回参数页改 |

## 10. 版本与维护

- 口径来源：源码逐行核对 + 线上实测 + 作者确认（2026-12）。与旧 `ecomskill` 公式有多处不同，见 `CHANGELOG.md`。
- 站点改版（id/文案变）时，先只读核对 `references/` 再动脚本；新旧版差异看 §0.1。
- **技能版本 ≠ 站点调试接口版本**：本技能版本在 frontmatter/`CHANGELOG.md`/`manifest.yaml`；线上 `window.__ecomplan.version` 是站点调试接口契约版本。两者独立，改技能不必改接口版本。
