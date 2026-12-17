# runtime API 速查（`window.__ec`）

文件：`runtime/ecomplan.js`（单文件 kit）。装一次就在**当前页面**得到 `window.__ec`。
**换页（browser_navigate / reload）后 `window.__ec` 会消失，必须重新装并 `probe()`。**

## 0. 装载（每个新页面一次）

### 用 Playwright MCP 的 `browser_evaluate.function`

```js
async () => {
  const src = await (await fetch('/ecomplan-skill/dist/runtime/ecomplan.js', { cache: 'no-store' })).text();
  (0, eval)(src);                    // 定义 window.__ec
  return await window.__ec.probe();  // 必须 status=ready + interfaceOk=true
}
```

### 用 `browser_run_code_unsafe`

```js
async (page) => page.evaluate(async () => {
  const src = await (await fetch('/ecomplan-skill/dist/runtime/ecomplan.js', { cache: 'no-store' })).text();
  (0, eval)(src);
  return await window.__ec.probe();
})
```

注意：

- 相对路径是同源地址，当前页必须已在 `https://ecomplanprofitsimulator.lnsaw.com`。
- 页面导航后要重新执行装载；同一页面不用重复装载。
- 如果 harness 不能 fetch：把 `runtime/ecomplan.js` 全文作为脚本注入页面（结果仍是 `window.__ec`），然后照常调用。**不要为此另起本地 HTTP 服务，也不要改 kit 源码。**
- 装完先 `probe()`；`status === 'ready' && interfaceOk === true` 才能继续。

## 1. 同一页里的调用（`browser_evaluate.function`）

```js
() => window.__ec.probe()
() => window.__ec.state()
() => window.__ec.params()
() => window.__ec.report()
() => window.__ec.report({ fields: ['profit', 'revenue', 'costProfitRate'] })
() => window.__ec.report({ detail: 'full' })
() => window.__ec.graph()
() => window.__ec.graph({ detail: 'full' })
() => window.__ec.summary()
() => window.__ec.compare()
() => window.__ec.scan({ inputs: { 'roi-graph-end': 5.5 } })
() => window.__ec.act({ action: 'fillParams', args: { fields: { salePrice: 100, payOrderNumber: 100 } } })
```

所有方法返回统一信封：

```js
{ ok: true, op, at, data }
{ ok: false, op, at, error: { code, message, detail } }
```

`ok:false` 时停下按 `error.code` 处理（见 `SKILL.md` §6）。

## 2. 只读方法

| 方法 | 页面 | data 关键字段 |
|---|---|---|
| `probe()` | 任意 | `status`, `interfaceVersion`, `interfaceOk`, `page`, `ready`, `error`, `data{present,type,keys/len}`, `graph{type,...}` |
| `state()` | 工作台 | `workspaceId`, `workspaceName`, `workspaces[]`, `groups[]`, `activeGroupId`, `activeGroupName`, `plans[]`, `urlTemplates` |
| `params()` | 参数页 | `empty`, `saved`, `values{sale,refund,goods,gift,expensePerOrder,expenseMNPerOrder,expenseFixed,advertising}`, `counts`, `checks` |
| `report(options?)` | 报告页 | 见 §3 |
| `graph(options?)` | 6 张图 | 见 §4 |
| `summary()` | 汇总页 | `workspace`, `planCount`, `skippedPlanIds`, `totals`, `rates`, `costStructure`, `refundCostStructure`, `waterfall`, `charts`, `details`, `plans`, `checks` |
| `compare()` | 对比页 | `workspace`, `baselineId`, `order`, `plans`, `skippedCount` |

### state() 的 urlTemplates

`urlTemplates.planParams` / `urlTemplates.planReport` 里是带 `{w}/{g}/{p}` 占位符的路径。
用 `workspaceId + groupId + planId` 替换（`groupId` 用 `activeGroupId`，或 `groups[].id`）。

### params()

- `empty:true, saved:false` = 新方案还没保存过参数（`data` 里 `values` 不存在）。
- `values` 的比例是 **0–1 小数**（0.13=13%）；`counts` 是 5 张表的行数。
- `checks.refundSumMatchesTotal` 校验三段退款率之和是否等于 `refundTotalPer`。

## 3. `report(options?)`

默认是 **summary**（约 1–2k 字符，不含 tables/derived）：

```
data.page, title, ids, interfaceVersion, planName, reportId, computedAt, profitState,
data.detail = 'summary',
data.metrics = { orderCount:{id,name,unit,text,value}, ... 共17 },
data.tax = { vatOutput:number, vatInput, vatDeemed, vatPayable, taxable15, incomeTax15, taxable30, incomeTax30 },
data.checks = 5 条恒等式, data.emptyMetrics = ['roi', ...], data.unitsNote, data.hint
```

options：

| options | 结果 |
|---|---|
| `{}` / `{detail:'summary'}` | 上面的 summary |
| `{detail:'full'}` 或 `{tables:true}` | 再加 `tax` 完整对象、`derived`、`tables{goods,gift,expense}`（表头/行/页脚） |
| `{fields:['profit','revenue','costProfitRate']}` | `metrics` 只保留这些 key（未知 key → `E_UNKNOWN_FIELD`，并列可用的） |

17 个 metrics 的 key：`orderCount`, `validOrderCount`, `gmv`, `saleAmount`, `revenue`, `adCost`, `totalCost`, `profit`, `adReturnRate`, `costProfitRate`, `profitRate`, `refundCost`, `refundProfit`, `roi`, `netRoi`, `taxAdd15`, `taxAdd30`。
`value` 为 `null` 表示页面 `--`（不是 0）。

示例：

```js
() => window.__ec.report({ fields: ['profit', 'revenue', 'profitRate', 'costProfitRate'] })
() => window.__ec.report({ detail: 'full' })   // 要明细表时
```

## 4. `graph(options?)`

默认 summary（不含原始数组）：

```
data.page, name, graphType, ids, interfaceVersion, fingerprint, scanInputs,
data.detail = 'summary',
data.analysis = ...
data.graphSummary = { type, xLength, yLength, seriesNames, cellCount }
```

- 折线 `analysis`：`zeroCross`, `profitableRanges`, `profitMax`, `profitMin`, `growthMax`, `adCostCross`, `atBreakEven`, `seriesStats`。
- 热力图 `analysis`：`total`, `positiveCount`, `profitMax`, `profitMin`, `positiveRange`, `axes`, `byX`, `byY`。
- `{detail:'full'}` 才额外返回 `data.graph`（完整 `x/series` 或 `x/y/cells`）。
- `analysis.atBreakEven` 的率是 **小数**（0.05=5%）；`analysis.seriesStats` 也是原始小数。

## 5. `scan(options)`

`window.__ec.scan({ inputs: { ... }, detail?: 'summary'|'full', maxPoints?: 2000, timeoutMs?: 120000 })`

- 只写要改的输入框 id（见 `graph().data.scanInputs`）。
- 与当前扫描框一致 → `data.unchanged:true`，不会点击。
- 返回在 graph 视图基础上加：`unchanged`, `points`, `waitedMs`, `requested`, `effectiveInputs`, `clamped`, `toasts`。
- 超过 `maxPoints`（默认 2000）→ `E_SCAN_TOO_LARGE`。
- 站点会 clamp 越界值，以 `effectiveInputs` 为准（`clamped` 说明请求值 vs 实际值）。
- 扫描不落库；要改方案请回参数页 `act fillParams` → `act saveParams`。

## 6. `act({action, args})`

action 列表与 args：见 `SKILL.md` §5 的表；每次调用只做一个动作。
例：

```js
() => window.__ec.act({ action: 'selectGroup', args: { groupId: '…' } })
() => window.__ec.act({ action: 'createGroup', args: { name: '新组' } })
() => window.__ec.act({ action: 'createPlan', args: { name: '新方案' } })
() => window.__ec.act({ action: 'fillParams', args: { fields: { salePrice: 100 } } })
() => window.__ec.act({ action: 'saveParams', args: {} })
```

写操作在返回前会核对 DOM / `__ecomplan`；**保存后仍须 `params()` 回读并比对**。
