# 方案参数：三层结构、工作台操作与字段填写

> **何时读我**：要在某个数据空间/方案组里新建或修改方案、打开参数页填参数、排查「填了没生效 / 报表为空 / 报告页报错」时读本篇。口径来源：源码实证 + 线上实测，2026-12。
> **站点版本差异（2026-12 起）**：① 页面提供只读接口 `window.__ecomplan.data`（已保存参数 DTO），`ops/read-page.js` 首选读它；② 商品/赠品/支持的表格行带 `data-row-index`，方案卡片带 `data-plan-id`，数据空间行带 `data-workspace-id`；③ 采购金额/采购数量现在会持久化并参与成本计算；④ **百分比支出未选「来源字段」时保存会被拦下并提示**（不再是静默算 0）；⑤ 保存按钮点击后会等落库完成再打开报告页；⑥ 工作台顶部新增「导出数据」按钮（导出全部本地数据 JSON 备份）。


## 1. 三层结构与 URL

| 层级 | 真实存储 | 要点 |
|---|---|---|
| 数据空间 | 固定库 `profitSimulation_systemDB` 的 `workspaces` | **一个数据空间 = 一个 IndexedDB 库**，库名就是它的 id（UUID） |
| 方案组 | 该库的 `planGroups` | 属于当前数据空间；允许同名（重名不拦） |
| 方案 | 该库的 `planMetas` + 同库 `planParams` | 参数的 `id` **复用方案 id**（两者相等） |

- 三层 id 都是 UUID。工作台页 `/page/workbench/workbench.html` **不读任何 URL 参数**。
- 参数页：`/page/planParams/planParams.html?workspaceId=<uuid>&groupId=<uuid>&planId=<uuid>`；报告页：同三个参数，路径换成 `/page/planReport/planReport.html`。
- 直接拼 URL 的规则：三个参数必须齐全、必须是同一数据空间下真实存在的记录。缺任意一个或查不到，整个 body 会被替换成 `方案不存在，或已被移除。`，页头、卡片、保存按钮全部消失——**用 `#savePlanParams` 是否存在判断页面是否真的打开**，不要看 HTTP 状态或标题。
- 拼 URL 的风险：`groupId` 与 `planId` 跨数据空间混用、复用已删除方案的旧 URL，都会落进上面的空页面。能点就不拼：工作台方案卡片上的参数按钮与查看报告按钮由页面自己拼 URL 并在新标签打开。
- 方案卡片：**新版有 `data-plan-id`**；旧版没有 id，只能按 `.plan-item-name` 文本定位再取卡内按钮。方案组条目一直有 `data-group-id`。

## 2. 工作台操作

| 操作 | 入口（id / class + 文案） | 输入与确认 | 结果 / 提示 |
|---|---|---|---|
| 新建数据空间 | `#workspace-show-btn`（数据空间）→ `#create-space-btn`（新建） | 标题「新建工作区」：`#workspace-name-input`、`#workspace-description-input` → `#save-workspace-btn`（保存） | toast `工作区创建成功`；**新空间是禁用状态（`enabled:false`），不会自动切换过去**，必须再激活 |
| 激活数据空间 | `#workspace-table` 里按名称定位行 → 行内 `.workspace-activate-btn`（激活） | — | toast `工作区启用成功` 后**整页自动刷新**；等 `#create-group-btn` 重新出现再继续 |
| 修改数据空间 | 行内 `.workspace-edit-btn`（修改） | 同新建，标题「编辑工作区」 | toast `工作区保存成功` |
| 删除数据空间 | 行内 `.workspace-remove-btn`（删除） | 第一次 `#remove-workspace-confirm-btn` → 第二次 `#remove-workspace-confirm-btn-agin`（均文案「确认删除」） | **不可逆：删的是整个 IndexedDB 库**；删当前启用空间会 toast `无法删除当前启用的工作区，请先切换到其他工作区再删除！` |
| 新建方案组 | `#create-group-btn`（新建） | `#group-name-input`、`#group-description-input` → `#save-group-btn`（保存） | toast `方案组创建成功`；空名 toast `请输入方案组名称` |
| 选择/激活方案组 | `#group-content` 内 `.group-item`（按 h5 名称文本定位） | — | 右侧 `#group-detail` 显示、`#active-group-name` 更新；**未选组时新建方案会被拦** |
| 修改方案组 | `#modify-group-btn`（修改） | 同新建，标题「编辑方案组」 | toast `方案组更新成功`；未激活组时点它抛未捕获异常且无提示 |
| 删除方案组 | `#remove-group-btn`（删除） | `#remove-group-confirm-btn`（确认删除） | 同时删该组全部方案元数据，**不删已存的参数记录**；toast `删除成功` |
| 新建方案 | `#create-plan-btn`（新建方案） | `#plan-name-input`、`#plan-description-input` → `#save-plan-btn`（保存） | 成功却提示 `方案更新成功`（页面 bug，不是失败）；未选组 toast `请先选择一个方案组` |
| 修改方案基本信息 | `.plan-item` 内 `.plan-edit-btn` | 同新建，标题「编辑方案」 | 同 `方案更新成功` |
| 进参数页 | `.plan-item` 内 `.plan-to-params-btn`（title「调整方案」，线上实测 `class="plan-action-btn plan-to-params-btn"`） | — | 新标签打开参数页 |
| 复制方案 | `.plan-item` 内 `.plan-copy-btn` | — | 新名 = 原名 + ` - 复制` + 时间戳；复制元数据与全部参数 |
| 删除方案 | `.plan-item` 内 `.plan-delete-btn` | `#remove-plan-confirm-btn`（确认删除） | toast `删除成功`；**不级联删参数记录** |

新建流程（必须按序）：

1. 打开工作台，等 `#create-group-btn`。
2. 目标数据空间不是当前空间时：`#workspace-show-btn` → 在 `#workspace-table` 找名称匹配行 → `.workspace-activate-btn` → 等整页刷新完成。
3. 需要新空间时：`#create-space-btn` → 填名 → `#save-workspace-btn` → 再执行第 2 步激活（否则组会建在旧空间里）。
4. `#create-group-btn` → 填 `#group-name-input` → `#save-group-btn` → 等 `#group-content` 出现该名称的 `.group-item`。
5. 点该 `.group-item` → 等 `#active-group-name` 文本等于组名（不等就会触发「请先选择一个方案组」）。
6. `#create-plan-btn` → 填 `#plan-name-input` → `#save-plan-btn` → 等 `.plan-item-name` 出现新名称。
7. 名称只用常规字符：名称会被直接拼进页面 HTML，含 `<`、`&` 可能破坏列表。

## 3. 参数页字段全表

单位约定：比例/税率/回收率一律填**百分数**（填 13 表示 13%），保存时内部 `/100`；金额单位元，4 位小数。

### 3.1 目标（点「保存」时校验最关键的一块）

| 字段 id | 页面文案 | 控件 | 默认 | 单位 | 必填 | 填错后果 |
|---|---|---|---|---|---|---|
| `sale_price` | 售价 | number | 空 | ¥ | 是 | 空/0/负 → toast `请输入有效的正数作为售价`，整次保存中止 |
| `sale_Number` | 目标单量 | number | 空 | 单 | 是 | 空/0/小数/负 → `请输入有效的正整数作为单量`（必须整数，1.5 直接报错） |
| `sale_method_cost` / `sale_method_fair` | 销售金额分摊（label「成本分摊法」「公允分摊法」） | radio | `cost` 选中 | — | 默认即可 | 选公允分摊但所有商品公允价值为 0 → 权重除零，售价/收入变 NaN |
| `refund_bef_per` | 售前退款 | number | 空（按 0） | % | 否 | 越界 → `请输入有效的售前退款比例（0-100%）` |
| `refund_ing_per` | 售中退款 | number | 空（按 0） | % | 否 | 越界 → `请输入有效的售中退款比例（0-100%）` |
| `refund_aft_per` | 售后退款 | number | 空（按 0） | % | 否 | 越界 → `请输入有效的售后退款比例（0-100%）`；三者合计 >100 → `退款比例总和不能超过100%` |

### 3.2 推广

| 字段 id | 页面文案 | 控件 | 默认 | 单位 | 必填 | 填错后果 |
|---|---|---|---|---|---|---|
| `advertising_name` | 推广名称 | text | 空 | — | 否 | **留空则整块推广不保存**（不报错），报告里广告相关指标为 `--` |
| `advertising_roi` | ROI | number | 空 | 倍 | 名称非空时是 | 空/0/负 → `请输入有效的广告ROI` |
| `advertising_rate` | 推广税率 | number | 6 | % | 否 | 越界 → `请输入有效的广告税率（0-100%）` |
| `advertising_refund_bef_rec` / `_ing_rec` / `_aft_rec` | 售前/售中/售后回收率 | number | 0 | % | 否 | 越界 → `请输入有效的广告售前/售中/售后回收率（0-100%）`；默认 0 = 退款单的广告费全额损失 |

### 3.3 商品信息 / 赠品信息（表格行，输入在共享模态框里）

商品信息与赠品信息是两张表、两套模态框，但字段逐项同构：商品 id 前缀 `goods-`、赠品 `gift-`，下文 `*` 代表任一前缀；赠品特有两行单独标出。

| 字段 id | 页面文案 | 控件 | 默认 | 单位 | 必填 | 填错后果 |
|---|---|---|---|---|---|---|
| `*-name` | 商品名称 / 赠品名称 | text | 空 | — | **是** | 空 → 商品 `商品名称不能为空`，赠品 `礼品名称不能为空`（原文是「礼品」） |
| `*-num` | 件数 | number | 1 | 件 | 否 | 空/非数字按 1；显式填 0 的整行会在保存时被判非法并跳过 |
| `*-purchase_amount` / `*-purchase_quantity` | 采购金额 / 采购数量 | number | 0 | ¥ / 件 | 否 | 新版**已持久化**并参与成本；旧版不持久化（见 §7-2） |
| `*-cost_withtax` | 含税成本 | number | 0 | ¥ | 否 | 与不含税成本互为反算，见 §7-1；填错直接抬总成本 |
| `*-cost_notax` | 不含税成本 | number | 0 | ¥ | 否 | 同上 |
| `*-input_rate` | 进项税率 | number | 13 | % | 否 | >100 该行构造失败被跳过 |
| `*-output_rate` | 销项税率 | number | 空 | % | 否 | 商品空 → 回落进项税率；**赠品空 → 固定 13%，不回落**（见 §7-3） |
| `*-fair_value` | 公允价值 | number | 0 | ¥ | 条件必填 | 选公允分摊法时必须有 >0 的值，否则报告 NaN |
| `*-refund_bef_rec` / `_ing_rec` / `_aft_rec` | 售前/售中/售后回收率 | number | 100 | % | 否 | 默认 100% = 退款零损失；调低会抬高有效成本 |
| `gift-deemedSale` / `gift-salesExpense` | 视同销售（是 / 否） | radio | `gift-salesExpense` 选中（=销售费用） | — | 默认即可 | 选「是」→ 赠品多一笔销项税；两种都进总成本 |

确认添加：`#addGoodsBtn` / `#addGiftBtn`。新增按钮无 id，只能按 `button[data-bs-target="#paramsModal_Goods"]`（文案「新增商品」）和 `#paramsModal_Gift`（「新增赠品」）区分。

### 3.4 每单支出（前缀 `expensePerOrder-`）

| 字段 id | 页面文案 | 控件 | 默认 | 单位 | 必填 | 填错后果 |
|---|---|---|---|---|---|---|
| `expensePerOrder-name` | 支出名称 | text | 空 | — | **是** | 空 → `费用名称不能为空` |
| `expensePerOrder-value` | 支出成本 | number | 空 | ¥ / % | 否 | 百分比模式必须配合「来源字段」；旧版静默 0，新版保存时拦下 |
| `expensePerOrder-input_rate` | 进项税率 | number | 6 | % | 否 | >100 该行被跳过 |
| `expensePerOrder-cost_type_money` / `_percent` | 成本类型：固定金额 / 百分比 | radio | `_money` | — | 默认即可 | 选百分比后表格显示「指定比例」（不是「百分比」） |
| `expensePerOrder-base` | 来源字段 | select | `-` | — | 选项只有 `-` / `售价` | 旧版：百分比选 `-` → 静默 0；新版：保存被拦下 |
| `expensePerOrder-with_tax` / `_no_tax` | 来源类型：含税 / 不含税 | radio | `_with_tax` | — | 默认即可 | 多税率方案选「含税」→ 基数缺失，费用恒 0（§7-5） |
| `expensePerOrder-refund_bef_rec` / `_ing_rec` / `_aft_rec` | 售前/售中/售后回收率 | number | 0 | % | 否 | 默认 0 = 全额损失 |

确认添加：`#addexpensePerOrderBtn`。

### 3.5 部分订单支出（前缀 `expenseMNPerOrder-`）

| 字段 id | 页面文案 | 控件 | 默认 | 单位 | 必填 | 填错后果 |
|---|---|---|---|---|---|---|
| `expenseMNPerOrder-name` | 支出名称 | text | 空 | — | **是** | 空 → `费用名称不能为空` |
| `expenseMNPerOrder-order_per` | 占比比例 | number | 0 | % | UI 必填，代码不校验 | 填 0 则该支出命中 0 单、费用为 0 |
| `expenseMNPerOrder-value` | 支出成本 | number | **1**（不是 0） | ¥ / % | 否 | 漏改默认 1 会凭空多一笔费用 |
| `expenseMNPerOrder-input_rate` | 进项税率 | number | 6 | % | 否 | — |
| `expenseMNPerOrder-cost_type_money` / `_percent` | 成本类型 | radio | `_money` | — | 默认即可 | 同上 |
| `expenseMNPerOrder-base` | 来源字段 | select | `-` | — | 选项 `-` / `售价` | 旧版百分比选 `-` → 静默 0；新版保存拦下 |
| `expenseMNPerOrder-with_tax` / `_no_tax` | 来源类型 | radio | `_with_tax` | — | 默认即可 | 同上 |
| `expenseMNPerOrder-refund_bef_per` / `_ing_per` / `_aft_per` | 售前/售中/售后退款率（**本项自己的**，独立于全局退款率） | number | 0 | % | 否 | 合计 >100 该行被跳过 |
| `expenseMNPerOrder-refund_bef_rec` / `_ing_rec` / `_aft_rec` | 售前/售中/售后回收率 | number | 0 | % | 否 | 默认 0 = 全额损失 |

确认添加：`#addexpenseMNPerOrderBtn`。

### 3.6 固定支出（前缀 `expenseFixed-`）

| 字段 id | 页面文案 | 控件 | 默认 | 单位 | 必填 | 填错后果 |
|---|---|---|---|---|---|---|
| `expenseFixed-name` | 支出名称 | text | 空 | — | **是** | 空 → `费用名称不能为空` |
| `expenseFixed-value` | 支出成本 | number | 空 | ¥ / % | 否 | 选百分比 + 来源 `-` → 费用 0 |
| `expenseFixed-input_rate` | 进项税率 | number | 6 | % | 否 | — |
| `expenseFixed-cost_type_money` / `_percent` | 成本类型 | radio | `_money` | — | 默认即可 | — |
| `expenseFixed-base` | 来源字段 | select | `-` | — | UI 称条件必填 | 可选项只有 `-` / `付款金额` / `销售金额` / `收入` / `利润`；选「利润」= 按提成前利润提成 |

固定支出**没有**「来源类型（含税/不含税）」单选。确认添加：`#addexpenseFixedBtn`。

### 3.7 保存

| 按钮 id | 文案 | 行为 |
|---|---|---|
| `savePlanParams` | 保存方案 | 收集整页→保存；不跳转、不开新标签 |
| `goReport` | 保存并查看报告 | 新版：等落库完成再开报告页；旧版不等（可能读到旧参数） |

## 4. 表格型输入的真实机制（最容易写错的地方）

- 5 个表格的 tbody id 固定：`#goodsContainer`、`#giftContainer`、`#expensePerOrderContainer`、`#expenseMNPerOrderContainer`、`#expenseFixedContainer`。
- **行内没有输入框，也永远没有行号**（不存在 `goods-name-0` 这类 id）：一行就是 `<tr>` + 若干展示文本 `<td>` + 两个按钮 `.modify`（铅笔）/ `.remove`（垃圾桶）。行上没有 id、没有 `data-*`。
- 新增与修改都走**共享模态框**：输入框 id 固定、全页唯一、无行号（`goods-name`、`gift-name`、`expensePerOrder-name`…），同一时刻只有一套。
- 新增：点卡片右上「新增商品/新增赠品/新增支出」→ 填模态框 → 点确认按钮（`#addGoodsBtn`、`#addGiftBtn`、`#addexpensePerOrderBtn`、`#addexpenseMNPerOrderBtn`、`#addexpenseFixedBtn`）→ tbody 末尾追加一行。三个「新增支出」文案完全相同，只能靠 `data-bs-target` 定位（`#paramsModal_ExpensePerOrder` / `#paramsModal_ExpenseMNPerOrder` / `#paramsModal_ExpenseFixed`）。
- 修改：点该行 `.modify` → 代码把该行文本回填到模态框 → 点确认 → **原地改**该行，不新增。编辑商品/赠品行：旧版会重置「采购金额/采购数量」为 0，新版保留。
- 删除：点该行 `.remove` → 行立即被移除，随后页面抛**未捕获 TypeError**（找不到行号元素）。**行确实删掉了，不要被这个报错误导去重试或判定失败**。同理，删除后行号/计数器不会修正（本来也不显示）。
- 模态框时机：下拉「来源字段」在模态框**完全显示时**才重建并重置为 `-`；关闭时表单 `reset()`。所以顺序必须是「等模态框显示 → 先选下拉/radio → 再填文本框 → 点确认 → 等模态框隐藏 → 再读表格」。
- 读表格必须按列索引取 `td` 文本，且文本含 `¥`、千分位逗号、`%`（如 `¥1,234.0000`、`13.00%`），直接 `Number(text)` 会得 `NaN`，必须先清洗。

列索引：商品 0 名称 / 1 件数 / 2 含税成本 / 3 不含税成本 / 4 公允价值 / 5 进项税率 / 6 销项税率 / 7-9 三段回收 / 10 操作；赠品在商品基础上第 10 列插「费用类型」、操作移到 11；每单支出 0 名称 / 1 成本 / 2 进项税率 / 3 成本类型 / 4 基于 / 5 基于含税 / 6-8 回收 / 9 操作；部分订单支出在每单支出基础上第 1 列插「订单比例」、第 7-9 列插三项退款率；固定支出 0 名称 / 1 成本 / 2 进项税率 / 3 成本类型 / 4 基于 / 5 操作。

## 5. 最小可算输入（能出数的最小集合）

- **最小集合**：`sale_price`（>0）+ `sale_Number`（正整数）+ **至少 1 条合法商品行**（名称非空、成本可算出；两个税率留默认 13 即可）。
- **商品数组为空 → 报告整页报错**：计算时要读第一个商品的销项税率，会抛 `Cannot read properties of undefined`，报告主卡、图表、明细表全部不出。参数页仍能保存成功，所以「保存成功」不能当「能出报告」。
- **推广名称留空**：广告相关指标全部保持 `--`（推广回报率、ROI、净ROI、广告收入占比、15/30 调增）。
- **有推广名称但广告有效成本算出来是 0**（如 ROI 极大、或退款率 100% 且回收率 100%）：广告派生指标从未赋值，报告渲染抛错并中断后续图表与明细表。
- **没有赠品、没有支出**：等价于该项不计，不报错，相关成本为 0。
- **`0` 不会显示成 `--`**：读到 `0.0000` 说明该项算出来就是 0，不是缺数据；读到 `--` 要查「推广是否配置」或「页面是否已渲染中断」。
- 指标口径与 `--` 的完整判别见 `references/report.md`。
- 选了公允分摊法却所有商品公允价值为 0：权重 0/0 → 售价、收入 NaN。

## 6. 校验与提示（全部是页面内 toast，不是浏览器原生弹窗）

机制：校验提示统一出现在 toast 文本里，保存阶段的以 `错误：` 开头、只提示一次；页面没有原生确认弹窗，删除确认走 Bootstrap 模态框。

| 触发 | toast 原文 |
|---|---|
| 售价空/0/负 | 请输入有效的正数作为售价 |
| 单量空/0/非整数/负 | 请输入有效的正整数作为单量 |
| 三段退款率越界 | 请输入有效的售前/售中/售后退款比例（0-100%） |
| 三段退款率之和 >100 | 退款比例总和不能超过100% |
| 有推广名称但 ROI 空/0/负 | 请输入有效的广告ROI |
| 推广税率/三个回收率越界 | 请输入有效的广告税率（0-100%）；三个回收率分别提示「请输入有效的广告售前回收率（0-100%）」等 |
| 添加行时名称为空 | 商品名称不能为空 / 礼品名称不能为空 / 费用名称不能为空 |

- 保存成功：`方案参数保存成功！`；保存异常：`保存方案参数时出错：<原因>`。
- **单行非法不中止保存**：构造模型失败的行只 toast「跳过…行（名称）：原因」然后跳过，**其余行照常保存，最后仍然提示 `方案参数保存成功！`**。原文模板：`跳过商品行（名）：原因` / `跳过礼品行（名）：原因` / `跳过单订单费用行（名）：原因` / `跳过每万单费用行（名）：原因` / `跳过固定费用行（名）：原因`。
- 因此铁律：看到「跳过…行」或要确认参数真的落库，必须**回读表格/重新读参数**复核，不能只看保存成功提示。
- 工作台侧 toast：`请输入方案组名称`、`方案组创建成功`、`方案组更新成功`、`保存方案失败`、`请先选择一个方案组`、`删除成功`、`工作区创建成功`、`工作区启用成功`、`无法删除当前启用的工作区，请先切换到其他工作区再删除！`。

## 7. 参数页典型翻车点（全部源码实证）

| # | 现象 | 真相与改法 |
|---|---|---|
| 1 | 商品成本自动变了 / 重开页面后不含税成本对不上 | 成本只在点「确认添加」时算一次，不实时联动；优先级：采购金额且采购数量 >0 → 金额/数量；否则含税成本 → 反算不含税；否则不含税 → 反算含税。加行时用**销项税率**，重开页面由模型用**进项税率**反算，两者不同就对不上 |
| 2 | 填了采购金额、数量，保存后没了 | **仅旧版**：这两个字段不持久化（保存写死 0）。新版已持久化并参与成本 |
| 3 | 赠品销项税率留空，却按 13% 算 | 赠品销项留空**不回落进项税率**，模型默认 13%（商品才会回落）。与页面文案「不填写等于进项税率」不符；要么显式填，要么确认 13% 是想要的 |
| 4 | 保存被拦住，提示退款比例总和 | 三段退款率之和必须 ≤100%，目标/推广各自有独立上限 |
| 5 | 多税率方案里每单支出按百分比算出来恒为 0 | **仅旧版**：多税率分支缺少「销售金额_单」。新版已补，不再恒 0 |
| 6 | 百分比支出金额是 0，没有任何提示 | 「来源字段」默认 `-` 且代码不校验；`-` 时百分比不生效、退回固定金额（而百分比模式存的固定金额是 0）。百分比必须显式选来源字段 |
| 7 | 表格里成本类型写着「指定比例」 | 保存时只认文本「固定金额」→ 固定金额，其它一律按百分比。别按「百分比」这个词去匹配 |
| 8 | 删行后页面报错 | 未捕获 TypeError，但行确实已删，不要重试 |
| 9 | 直接读表格数字得 NaN | 文本含 `¥`、`,`、`%`，必须先清洗 |
| 10 | 保存成功但少了几行 | 非法行被跳过（§6），必须回读 |
| 11 | 报告页数字是旧的 | **仅旧版**（goReport 不等保存）；新版已等落库。稳妥做法仍是先等「保存成功」toast 再开报告 |
| 12 | 单量填 1.5 被拒 | 必须正整数 |
| 13 | 下拉选了又变回 `-` | 下拉在模态框完全显示时才重建，必须等显示后再选 |
| 14 | 删掉方案组/方案后重建同名，数据像串了 | 删组/删方案**不级联删参数记录**，会留下孤儿数据；尽量别复用名称 |
| 15 | 新建方案却提示「方案更新成功」 | 页面 bug，不代表失败 |
| 16 | 名称里有 `<`、`&` 后列表异常 | 名称直接拼进 HTML，用常规字符 |
| 17 | 方案卡片找不到按钮 | 卡片无 id/data-id，先按 `.plan-item-name` 文本定位卡片再取卡内 class |

## 8. 推荐操作序列

```text
# 0) 读工作台现状（只读）
browser_navigate /page/workbench/workbench.html
browser_evaluate 粘贴 ops/read-state.js   # 返回当前数据空间 / 方案组 / 方案
wait #create-group-btn

# 1) 需要时切换数据空间（激活会整页刷新，重等 #create-group-btn）
click #workspace-show-btn -> 按名称找行 -> click .workspace-activate-btn
wait #create-group-btn

# 2) 建组 → 选组 → 建方案
click #create-group-btn -> fill #group-name-input -> click #save-group-btn
click .group-item(目标名) -> wait #active-group-name == 组名
click #create-plan-btn -> fill #plan-name-input -> click #save-plan-btn

# 3) 打开参数页（点卡片参数按钮，或自行拼三参数 URL）
wait #savePlanParams

# 4) 改方案前先读已存参数（只读）
browser_evaluate 粘贴 ops/read-params.js   # 扁平字段 + 5 张表的行

# 5) 填扁平字段
browser_evaluate 粘贴 ops/fill-params.js   # 传 {sale_price, sale_Number, refund_*, advertising_*}

# 6) 加表格行（每行一次：等模态框显示 → 填 → 点确认 → 等隐藏）
browser_evaluate 粘贴 ops/add-goods.js     # 商品/赠品走共享模态框
browser_evaluate 粘贴 ops/add-expense.js   # 改脚本内 CONFIG 选三类支出之一

# 7) 保存并复核
click #savePlanParams -> wait toast 文本 == 方案参数保存成功！
browser_evaluate ops/read-params.js        # 核对字段与行数，确认没有被「跳过」的行
# 需要报告时：自行打开 /page/planReport/planReport.html?workspaceId=..&groupId=..&planId=..
```
