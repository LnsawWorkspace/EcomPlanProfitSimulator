# 变更记录

## 2.1.0 — 2026-12-17（工程化重构，彻底重写）

**旧 v2.0.1 封存于 `oldskill/ecomplan-v2.0.1/`，只作追溯用，不再作为真相来源。**

### 结构

- 新增 `contract/site.json`：11 个页面、调试接口编号 2.1.0、17 个主指标 + 8 个税务指标 + 7 个 derived、3 张明细表、6 张图的完整契约。
- 新增 `runtime/src/` → `runtime/ops/` 的构建链（`tools/build.mjs`）：源码只一份，产出的是可直接传给 `browser_evaluate.function` 的自包含 async 函数；带 manifest sha256。
- 统一结果协议：`{ok, op, at, data}` / `{ok:false, error:{code,message,detail}}`；统一错误码表。
- 新增 `workflows/`：`build-plan.md`、`read-report.md`、`graphs-tune.md`、`summary-compare.md`，状态机写法。
- 新增 `tests/`：`live-browser.js`（线上契约 52 项）、`live-write-browser.js`（写入 E2E 31 项）及运行记录；`tools/verify.mjs` 静态 + 单测 142 项。

### 新能力

- `read-report.js`：返回 17 主指标（带 key/name/unit/value/text）、8 税务、7 derived、3 张明细表，含 5 条恒等式 checks。
- `read-graph.js`：直接读 `window.__ecomplan.graph`（D3 页），不再依赖 ECharts；返回 graph + analysis（zeroCross / profitableRanges / profitMax / growthMax / adCostCross / atBreakEven；热力图 byX/byY/positiveRange）。
- `scan-graph.js`：改 `CONFIG.inputs` 重新扫描，2000 点安全阀，回读被 clamp 的实际值。
- `act.js`：`selectGroup` / `createGroup` / `createPlan` / `deletePlan` / `deleteGroup` / `closeDialogs` / `fillParams` / `addGoods` / `addGift` / `addExpense` / `saveParams`；写后计数与回读。
- `read-state.js`：等 workbench 首屏组列表落定；workspaceId 取 IndexedDB enabled 空间并交叉校验 workspaceLabel。
- 新增 `read-summary.js` / `read-compare.js` / `read-params.js`（DTO unwrap + counts + 校验）。

### 对当前站点的适配（2026-12-06 之后的变化）

- **ECharts → D3**：6 张图页面不再有 `window.echarts`；`__ecomplan.graph` 由页面自己 publish。
- **弹窗入口**：新增/修改按钮是 `data-ui-open="#paramsModal_*"`，不再有 `data-bs-target`；弹窗显示状态是 `.ui-dialog.show`。
- **指标**：`ext_proi` 广告收入占比已从站点移除——从 18 指标变为 17 指标。
- **按钮仍有效**：`.plan-to-params-btn` 在选中方案组后的动态卡片中仍存在（静态首屏不是它）。
- **税收区**：报告页新增 `vatOutput/vatInput/vatDeemed/vatPayable/taxable_15/tax_15/taxable_30/tax_30`。
- 新增对比页 `planReportCompare` 与汇总页 `planReportSummary` 的 `__ecomplan.data` 读取。

### 站点修复（仅 `page/`，已获用户授权）

- `page/ecomplanDebug.js`：D3 图页在 `api.ready` 后停止旧的 ECharts 轮询，修复 180 秒后 `__ecomplan.ready` 被误置 false、error 被写成「图页在 180s 内未完成计算」的问题。
- `page/ecomplanDebug.js`：`__ecomplan.version` 从 `1.0.1` 改为 `2.1.0`。**这是调试接口编号，不是技能版本**：两者数值相同但互不相干（该文件顶部已注释说明）。
- 清理 runtime ops 的版本重复：`INTERFACE_VERSION = '2.1.0'` 和 `interfaceInfo()` 只在 `probe.js`；其余 op 不再带版本常量；删除 `KIT_VERSION`；生成文件的头部只留一行 `// op: …`，不再重复写版本。

### 验证（2026-12-17）

- `npm run verify`：142 checks / 0 fail。
- 线上契约套件：52 checks / 0 fail（11 页 + 6 图 + 汇总/对比；含 requiredIds 与 5 条恒等式）。
- 线上写入 E2E：31 checks / 0 fail；自建组/方案 → 填参 → 加商品/赠品/三类支出 → 保存 → 回读 → 报告 → 自动删除清理。
- `scanGraph`：ROI 图 `end` 10→5.5 成功（46 点，1214ms，无 clamp），重新加载恢复默认。

### 不再包含

- 不再有旧版那种「18 指标」图表/公式叙述、旧版 checklists 平台包、Bootstrap/旧版兼容兜底和页面特例长文。
- 不依赖 Node、npx 包或本地路径；运行时只用 Playwright MCP + `__ecomplan`。CUA 仅在需要视觉/手点兜底时使用。
