# 验证

## 1. 离线（每次改完必跑）

```powershell
npm run verify
```

会先 `tools/build.mjs` 重新生成单文件 `runtime/ecomplan.js`（`window.__ec`）和 `runtime/manifest.json`，再做：

- `tools/verify.mjs` 静态检查：版本、契约、kit 哈希/语法、公共函数只出现一次、只有 probe 带接口编号、API 可加载
- 纯函数单测：`__analyzeLine` / `__analyzeHeatmap` / `dtoUnwrap` / `toNumber`

当前基线：**104 checks passed, 0 failed**（含两条 live 结果的门禁）。

## 2. 线上契约套件（只读为主）

`tests/live-browser.js` 是一段 Playwright 代码函数，通过 Playwright MCP 的 `browser_run_code_unsafe` 执行。
它通过本地 dev server 装载 `runtime/ecomplan.js` → `window.__ec`，然后检查：
工作台 → state → selectGroup → params → report（summary / fields / full）→ 6 张图（summary/full）→ scan → summary → compare，
并逐个核对 `contract/site.json` 的 requiredIds、17 指标、5 条恒等式、6 张图结构。

启动 dev server（一个终端，保持运行；它只是把工作区文件通过 `127.0.0.1:8765` 给浏览器读）：

```powershell
node tools/serve.mjs
```

然后在 **同一台机器、已打开 ecomplan 页面的 Playwright MCP 浏览器**里调用：

```js
// browser_run_code_unsafe 的 code 参数
async (page) => {
  const src = await (await fetch('http://127.0.0.1:8765/tests/live-browser.js')).text();
  const fn = (0, eval)('(' + src + ')');
  const res = await fn(page);
  await fetch('http://127.0.0.1:8765/__result', { method: 'POST', body: JSON.stringify(res) });
  return { passed: res.passed, failed: res.failed };
}
```

- 第一次从 https 页面 fetch `http://127.0.0.1:8765` 时，Chromium 会弹「访问此设备上的其他应用和服务」权限条：点**允许**（这是本地 dev server，仅测试时用）。
- 失败时返回完整 `checks[]`（`pass:false` 的 `detail` 会说明缺什么）。
- 最近一次结果写成 `tests/live-last.json`：**68 checks passed, 0 failed**（2026-12-17）。

## 3. 线上写入 E2E

`tests/live-write-browser.js`：在同一个 workspace 中创建一个唯一命名的方案组 + 方案，走
`fillParams → addGoods → addGift → addExpense(perOrder money/percent, mnPerOrder, fixed) → saveParams → params → report`，
最后用 `deletePlan` + `deleteGroup` 清理自己的测试数据（**只删自己创建的**）。

```js
async (page) => {
  const src = await (await fetch('http://127.0.0.1:8765/tests/live-write-browser.js')).text();
  const fn = (0, eval)('(' + src + ')');
  const res = await fn(page);
  await fetch('http://127.0.0.1:8765/__result?file=write', { method: 'POST', body: JSON.stringify(res) });
  return { passed: res.passed, failed: res.failed, failedChecks: res.checks.filter(c => !c.pass) };
}
```

最近一次结果：`tests/live-write-last.json`：**31 checks passed, 0 failed**（2026-12-17）。

## 4. 扫描（scan）验证记录

2026-12-17 线上 `planReportRoiGraph`：`scan({inputs:{'roi-graph-end':5.5}})` → `ok:true, points:46, waitedMs:~1220, clamped:{}`，
`fingerprint` 从 `line:91:1:10:…` 变为 `line:46:1:5.5:…`，x 轴 1→5.5，46 点；该区间内无保本点（`zeroCross:[]`）与默认图 7.0216 一致。
扫描不落库：重新加载图页会回到方案参数默认区间。

## 5. 说明

- 静态/单测不需要浏览器；线上套件才需要 Playwright MCP 浏览器与 dev server。
- 线上套件依赖已有的示例数据（`示例-针织衫全成本（假设数据）` / `示例-拼多多女装`）；套件会自动遍历方案组寻找有已保存参数和商品行的方案。
- `tests/live-last.json`、`tests/live-write-last.json` 是运行记录，用 `node -e "..."` 看 `passed/failed` 即可；不要手改。
