# AIREADME.md — 给 AI 代理的站点契约

> **读者**：AI 助手 / Agent（LLM）。
> **用途**：不安装技能包时，也能正确理解本站；要执行操作，读站点上的技能发布版 `ecomplan-skill/dist/`。
> **最后更新**：2026-12-17
> **权威声明**：口径以源码为准（`service/SimulationCore.js`、`domain/`、`page/`）；本文与源码冲突时以源码为准。操作细节以 `ecomplan-skill/dist/SKILL.md` 为准。

## 1. 一句话

**全场景单品推演**：电商单品（一个 SKU × 一个具体场景/渠道）的利润沙盘。输入售价、目标付款单量、三段退款率、推广 ROI、商品/赠品成本、各类支出，输出利润报告与 6 张敏感性分析图。

- 纯前端 SPA，**无后端、无登录、无 HTTP API**；数据存在浏览器 IndexedDB。
- 图表页由 **D3** 渲染，数据通过 `window.__ecomplan.graph` 读取（不再依赖 ECharts 实例）。
- 计算：`SimulationCore.runSimulation`（Decimal 高精度）。
- 站点：https://ecomplanprofitsimulator.lnsaw.com （首页 https://www.lnsaw.com）

## 2. 页面与 URL

| 页面 | 路径 |
|---|---|
| 工作台 | `/page/workbench/workbench.html` |
| 推演参数 | `/page/planParams/planParams.html?workspaceId=&groupId=&planId=` |
| 利润报告 | `/page/planReport/planReport.html?workspaceId=&groupId=&planId=`（加 `&format=json` 输出 `<pre id="ecomplan-json">`） |
| 汇总报告 | `/page/planReport/planReportSummary.html?workspaceId=&planIds=id1,id2` |
| 方案对比 | `/page/planReport/planReportCompare.html?workspaceId=&planIds=id1,id2` |
| 6 张分析图 | `/page/planReport/planReport{Roi,Sale,Volume,SaleVolume,RoiSale,RoiVolume}Graph.html?workspaceId=&groupId=&planId=` |

- 参数页/报告页/图页需要 `workspaceId / groupId / planId` 三个 id；汇总与对比用 `workspaceId + planIds`（至少 2 个方案、同一数据空间、可跨方案组）。
- 缺少 id 或记录不存在时，页面会进入「方案不存在 / 参数读取失败」等错误态并写 `__ecomplan.error`。
- 图的 6 个文件 stem：`planReportRoiGraph`、`planReportSaleGraph`、`planReportVolumeGraph`、`planReportSaleVolumeGraph`、`planReportRoiSaleGraph`、`planReportRoiVolumeGraph`。

## 3. 数据模型

```
数据空间(Workspace) → 方案组(Plan Group) → 方案(Plan) → 参数
```

- **方案 = 一个 SKU × 一个具体场景/渠道**（日常自然 / 日常推广 / 大促 / 花呗人群…）。同一 SKU 不同场景 = 多个方案；数据空间/方案组只是容器，不参与计算。
- 方案组名称不可重复（页面会拦）；新建方案要挂在当前激活的方案组下。
- 站点不级联删参数：删组/删方案可能留下孤儿参数记录。

## 4. 参数语义（防坑表）

| 参数 | 正确语义 | 易错点 |
|---|---|---|
| 售价 | **成交一单的价格**（含税） | 不是单件价；满减/券请按实际到手价建方案 |
| 商品件数 | 一单里含几件该商品 | 只影响成本侧；收入 = 售价 × 单量 不变 |
| 采购金额 / 采购数量 | 不知道单价时的替代输入 | 与含税/不含税成本二选一；新版会持久化 |
| ROI | **输入值**；单笔广告费 = 售价 ÷ ROI ÷ (1 + 推广税率) | 不是「广告费 ÷ 销售额」；报告里的 ROI 直接显示输入值 |
| 三段退款率 | 售前（发货前）/ 售中（在途）/ 售后（签收后） | **三段分别填**；同一个总退款率不要填三次（会 ×3） |
| 部分订单支出的退款率 | **该批费用自己的退款情况**，独立于方案级退款率 | 因退款才发生的费用（逆向物流）→ 0；下单即发生（花呗）→ 该人群真实退款率 |
| 回收率 | **价值回收**：退款后这笔成本还能保住多少 | 100% = 全保住，0% = 全损；不是「钱能不能退回来」 |
| 支出「来源字段」 | 百分比支出的基数 | 每单 / 部分订单只有「售价」；固定支出有 付款金额 / 销售金额 / 收入 / 利润（**没有售价**） |

单位：参数页填百分比用百分数点（填 13 表示 13%），内部/`__ecomplan.data` 是 0–1 小数；报告页 DOM 显示的百分数是百分数点。详情见 `ecomplan-skill/dist/references/fields.md` 与 `model.md`。

## 5. 计算口径（简版）

- 有效单量 = 付款单量 − Σ `ceil(付款单量 × 各段退款率)`（三段各自向上取整）。
- 收入 = 退款后单量 × 售价 ÷ (1 + 销项税率)；销售额 = 退款后单量 × 售价。
- 有效成本 = 退款后成本 + Σ(成本 × 该段损失数量 × (1 − 回收率))。
- 广告费 = 单广告费 × 有效单量 + 各段损失（见下）：
  `单广告费 = (售价 ÷ ROI) ÷ (1 + 推广税率)`。
- 总成本 = 商品 + 赠品 + 每单支出 + 部分订单支出 + 固定支出 + 广告（都取有效成本）。
- 利润 = 收入 − 总成本（业务利润，**不含企业所得税**）。
- 利润率 = 利润 ÷ 收入；**成本利润率** = 利润 ÷ 总成本；推广回报率 = 利润 ÷ 广告有效成本（广告费为 0 时为 `--`）。
- 「因退款造成的利润损失」= 零退款理想利润 − 实际利润。
- 15% / 30% 调增 = `max(0, 广告费 − 收入 × 15%/30%)`，只作参考、不进利润；所得税参考 `= max(0, 调增后应纳税所得额) × 25%`（展示值，不是用户的实际应纳税额）。

## 6. 站点给 AI 的只读接口（2026-12 起）

| 能力 | 说明 |
|---|---|
| `window.__ecomplan` | `{ version, page, ids, domReady, ready, error, data?, graph?, graphFingerprint?, publishedAt? }` |
| 就绪信号 | `__ecomplan.ready === true`；`body[data-ecomplan-ready="1"]`；`document` 上的 `ecomplan:ready` 事件 |
| 错误态 | `__ecomplan.error` 为字符串；`body[data-ecomplan-error]` 同步写入 |
| `data` | 页面 DTO。参数/报告的金额与比率是嵌套 `{value, precision, options}`，不是扁平数字；工作台是 `groups/plans/activeGroupId/...`，图页用 `graph` |
| `graph` | 折线：`{type:'line', x, series:[{name,data}], scanInputs}`；热力图：`{type:'heatmap', x, y, cells:[[x,y,profit]], scanInputs}` |
| `graphFingerprint` | 图数据指纹；重新扫描后变化 |
| `&format=json` | 报告页输出结构化 JSON（`<pre id="ecomplan-json">`） |
| `window.ecomplanBackup.dump()` | 导出全部本地数据（只读；返回包含所有 IndexedDB 的备份对象） |

- `window.__ecomplan.version` 当前是 **2.1.0**：它只是 `page/ecomplanDebug.js` 里调试接口的编号，**不是站点版本，也不是技能版本**（和技能版本是两码事）。`window.__ecomplan.page` 是页面文件名 stem（如 `planReportRoiGraph`）。
- 读取前必须等 `ready === true`；`error` 非空时停止解读。
- 图页的 `__ecomplan.graph` 由页面自身在 D3 渲染完成后 publish；不需要也不存在 `window.echarts`。

## 7. AI 操作流程

1. 打开工作台（`/page/workbench/workbench.html`），读 `__ecomplan.data` 拿 `groups / activeGroupId / plans`；`workspaceId` 从 IndexedDB 当前 enabled 的数据空间取（`profitSimulation_systemDB` → `workspaces`）。
2. 需要新组/方案时通过页面 UI 新建（组名唯一）；进入参数页前确认 `workspaceId / groupId / planId` 三件套。
3. **先确认信息再填**：SKU + 场景、售价、付款单量、三段退款率、成本含不含票、推广、支出清单、税率、回收率。缺 2 项以上先问用户，不要瞎填。
4. 逐项录支出（见 §8）；百分比支出必须选来源字段；部分订单支出有自己的订单比例与三段退款率。
5. 保存 → 回读复核（行数/字段）→ 打开报告/图。
6. 报告先讲三个率（推广回报率 → 成本利润率 → 利润率），再说绝对数与结构。
7. 要按站点接口执行具体读写：读 `/ecomplan-skill/dist/SKILL.md`（单文件 runtime kit：`/ecomplan-skill/dist/runtime/ecomplan.js` → 页面内 `window.__ec`）。不要从 `dev/` 调发布物。

## 8. 支出怎么归类（简版）

| 判定 | 放哪 | 行内退款率 |
|---|---|---|
| 订单存在就必出 | 每单支出 | — |
| 只有部分订单才出 | 部分订单支出（填订单比例） | 见下 |
| 按方案整体算（含提成类） | 固定支出 | — |

- **因退款/退货才发生**（逆向物流、安抚补偿、二次销售处理费）→ 行内退款率 **0**。
- **下单即发生、人群不同**（花呗/信用卡）→ 该人群真实退款率。
- **发货/打包即发生**（快递、包材）→ 该批订单真实退款率。
- 不同承运商/仓/地区/支付方式**按实际逐行建**，订单比例 = 各自占比（MECE），不要擅自加权平均。
- 详细：`/ecomplan-skill/dist/references/expense-semantics.md`。

## 9. 报告与图怎么读

- **17 个主指标**：付款单量 / 有效单量 / 付款金额 / 销售额 / 收入 / 广告费 / 总成本 / 利润 / 推广回报率 / 成本利润率 / 利润率 / 成本损失 / 利润损失 / ROI / 净 ROI / 15% 调增 / 30% 调增。
  （旧文档的「广告收入占比」已从站点移除。）
- 税务区：销项税、进项税、视同销售补税、应纳增值税，以及 15%/30% 的调增后应纳税所得额、所得税参考。**利润不扣企业所得税**。
- 3 张明细表：商品 / 赠品 / 运营成本；另有瀑布图、成本结构、退款损失结构。
- **不设「及格线」**：不给「这个率偏低/健康」的绝对判断；只给保本点（数学边界）、用户目标、方案间相对比较。
- 6 张图：3 张折线（ROI / 售价 / 单量）+ 3 张热力图（售价×单量 / ROI×售价 / ROI×单量）。
  折线图的 `analysis` 有 `zeroCross / profitableRanges / profitMax / growthMax / adCostCross`；热力图有 `positiveRange / byX / byY / profitMax`。
- 图页的扫描输入是**沙盒**（不落库）；要落库，回参数页改并保存。
- 读法见 `/ecomplan-skill/dist/workflows/graphs-tune.md` 与 `/ecomplan-skill/dist/references/model.md`。

## 10. 数据与安全

- 数据只在本机浏览器（IndexedDB）；清缓存/换设备即丢。需要备份可读 `window.ecomplanBackup.dump()`。
- 删除是危险操作：删数据空间 = 删除整个本地数据库，不可恢复。
- 不收集、不上传任何数据；无后端可调。技能不得直接改 IndexedDB，所有写操作走页面控件。

## 11. 配套技能包（发布版 dist）

网站的 AI 一律读 **dist**（`dev/` 是工程源码，不要作为站点入口引用）：

| 文件 | 地址 |
|---|---|
| 技能主入口 | `/ecomplan-skill/dist/SKILL.md` |
| 流程：建方案 | `/ecomplan-skill/dist/workflows/build-plan.md` |
| 流程：读报告 | `/ecomplan-skill/dist/workflows/read-report.md` |
| 流程：图与调优 | `/ecomplan-skill/dist/workflows/graphs-tune.md` |
| 流程：汇总/对比 | `/ecomplan-skill/dist/workflows/summary-compare.md` |
| 计算模型 | `/ecomplan-skill/dist/references/model.md` |
| 字段字典 | `/ecomplan-skill/dist/references/fields.md` |
| 支出语义 | `/ecomplan-skill/dist/references/expense-semantics.md` |
| runtime kit | `/ecomplan-skill/dist/runtime/ecomplan.js`（→ `window.__ec`，API 说明 `/ecomplan-skill/dist/references/api.md`） |
| 版本记录 | `/ecomplan-skill/dist/version.md` |
| 上架信息 | `/ecomplan-skill/dist/manifest.yaml` |

- **AI 索引**：[/llms.txt](/llms.txt)（以上全部链接）。
- 站点根目录：`ecomplan-skill/dev/`（工程，含测试/工具/源码）与 `ecomplan-skill/dist/`（发布，20 个文件）。
- 装了技能包（Agent 技能目录）的，按技能执行；本文作为站点契约兜底。

## 12. 版本说明

- **技能版本**：**2.1.0**（见 `/ecomplan-skill/dist/version.md`）。
- `window.__ecomplan.version` 当前也是 **2.1.0**，但它是 `page/ecomplanDebug.js` 的调试接口编号，**和技能版本是两码事、互不影响**（说明见该文件顶部）。
