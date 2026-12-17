# 变更记录

## 2.1.0 — 2026-12-17（工程化重构）

**旧 v2.0.1 封存于 `oldskill/ecomplan-v2.0.1/`，只作追溯用，不再作为真相来源。**

### 结构

- `contract/site.json`：11 个页面、调试接口编号 2.1.0、17 个主指标 + 8 个税务指标 + 7 个 derived、3 张明细表、6 张图的完整契约。
- **单文件 runtime kit**：`runtime/src/` → `runtime/ecomplan.js`（`tools/build.mjs` 生成；`runtime/manifest.json` 记 sha256/bytes/api）。
  - 公共函数（`preflight`、`waitReady`、`dtoUnwrap`、`__analyzeLine`、`__analyzeHeatmap` 等）只出现一次。
  - 文件装到页面后得到 `window.__ec`：`probe / state / params / report / graph / summary / compare / scan / act`。
  - 不再有 9 个互抄公共库的 ops 文件；旧的 `runtime/ops/` 已删除。
- 仅在 `probe` 里保留 `INTERFACE_VERSION = '2.1.0'`（`window.__ecomplan` 调试接口编号，与技能版本是两码事）；其他源码不带版本常量。
- 结果统一信封：`{ok,op,at,data}` / `{ok:false,error:{code,message,detail}}`。
- 新增 `references/api.md`：装载方式、方法签名、options、返回形状与调用示例。
- `tests/`：`live-browser.js`（线上契约 68 项）、`live-write-browser.js`（写入 E2E 31 项）及运行记录；`tools/verify.mjs` 静态 + 单测 104 项。

### API 变化

- `report(options?)`：默认 **summary**（17 指标 + tax 数值 + checks + emptyMetrics；约 3k 字符，无 tables/derived）；
  `{detail:'full'}` 或 `{tables:true}` 给明细；`{fields:[...]}` 只留部分指标。
- `graph(options?)`：默认 **summary**（analysis + graphSummary，不带 91 点/360 格原数组）；`{detail:'full'}` 才带 `graph`。
- `scan({inputs, detail?, maxPoints?, timeoutMs?})`：默认返回 graph summary；`inputs` 只写要改的扫描框。
- 写操作统一走 `window.__ec.act({action,args})`（`selectGroup` / `createGroup` / `createPlan` / `deletePlan` / `deleteGroup` / `closeDialogs` / `fillParams` / `addGoods` / `addGift` / `addExpense` / `saveParams`）。
- 线上/本地调用：页面内 `fetch('/ecomplan-skill/dist/runtime/ecomplan.js', {cache:'no-store'})` → `eval` → `window.__ec.probe()`；**不用起本地 HTTP 服务**（详见 SKILL.md §0 / references/api.md）。

### 对当前站点的适配

- **ECharts → D3**：6 张图页没有 `window.echarts`，数据读 `window.__ecomplan.graph`。
- **弹窗入口**：`data-ui-open="#paramsModal_*"`（不再有 `data-bs-target`）；弹窗显示为 `.ui-dialog.show`。
- **指标**：`ext_proi` 广告收入占比已移除（18 → 17）。
- 报告新增税务区：`vatOutput/vatInput/vatDeemed/vatPayable/taxable_15/tax_15/taxable_30/tax_30`。
- 新增 `planReportCompare` / `planReportSummary` 的 `__ecomplan.data` 读取。
- 站点根 `AIREADME.md` / `llms.txt` / `robots.txt` / `README.md` 已改写；技能工程分 `dev/`（完整工程）与 `dist/`（干净发布包），网站 AI 入口只指 `dist`。

### 站点修复（仅 `page/`，已获授权）

- `page/ecomplanDebug.js`：D3 图页在 `api.ready` 后停止旧的 ECharts 轮询，修复 180 秒后 `__ecomplan.ready` 被误置 false、error 写成「图页在 180s 内未完成计算」。
- `page/ecomplanDebug.js`：`__ecomplan.version` 从 `1.0.1` 改为 `2.1.0`（仅调试接口编号，文件顶部已注明它与技能版本是两码事）。
- `page/*.html` 的 `ecomplanDebug.js` 引用加 `?v=2.1.0`，避免旧缓存继续触发 180s 问题。

### 验证（2026-12-17）

- `npm run verify`：**104 checks / 0 fail**（含两条 live 结果门禁；`__ec` 可加载、9 个方法可调用、公共函数只出现一次、仅 probe 带接口编号）。
- 线上契约套件：**68 checks / 0 fail**（摘要/完整/fields、6 图表、scan、汇总/对比、requiredIds、5 条恒等式）。
- 线上写入 E2E：**31 checks / 0 fail**（自建组/方案 → 填参 → 商品/赠品/三类支出 → 保存 → 回读 → 报告 → 自动清理）。
- `scan`：ROI 图 end 10→5.5，46 点，~1220ms，无 clamp。

### 不再包含

- 不再有旧版「18 指标」叙述、旧 checklists 平台包、Bootstrap/旧版兼容兜底或页面特例长文。
- 运行时不依赖 Node、npm 包或本地文件路径；只用 Playwright MCP + `__ecomplan`。CUA 仅在视觉核验/手点兜底时使用。
