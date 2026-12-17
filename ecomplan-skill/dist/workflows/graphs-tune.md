# 工作流 C/D：看分析图、扫码与调优

适用：「ROI 多少不亏」「保本点在哪里」「售价×单量扫一下」「把成本利润率调到 20%」。
约束：**图页的扫描输入是沙盒，不落库**。要改变方案，回参数页改并保存。

## 1. 选图并读

在报告 page 需要知道 `workspaceId / groupId / planId`（与报告 URL 相同）。

| 想知道 | 打开页面 |
|---|---|
| ROI 变化对利润的影响 | `planReportRoiGraph.html?…` |
| 售价变化对利润的影响 | `planReportSaleGraph.html?…` |
| 单量变化对利润的影响 | `planReportVolumeGraph.html?…` |
| 售价 × 单量 的利润 | `planReportSaleVolumeGraph.html?…` |
| ROI × 售价 的利润 | `planReportRoiSaleGraph.html?…` |
| ROI × 单量 的利润 | `planReportRoiVolumeGraph.html?…` |

```
browser_navigate → 图页 URL
probe.js → page 必须是这 6 个页名之一、ready
read-graph.js
```

`readGraph.data`：

- `graphType`：`line` / `heatmap`
- `graph`：原始序列（`x` + `series[{name,data}]`，或 `x` / `y` / `cells[[x,y,profit]]`）
- `fingerprint`：本次图数据指纹（重新生成后会变）
- `scanInputs`：当前页面扫描框的值
- `analysis`：已经算好的结论

### 折线图分析

| 字段 | 是什么 |
|---|---|
| `zeroCross` | 「利润」序列过零点的 x（线性插值）；**保本点** |
| `profitableRanges` | 利润 ≥ 0 的 x 区间 |
| `profitMax` / `profitMin` | 最大/最小利润及位置 |
| `growthMax` | 「利润增长率」最大点及其距第一个保本点的距离 |
| `adCostCross` | 利润 = 广告费（差值为 0）的 x；越靠左越早「赚的 ≥ 给平台的」 |
| `atBreakEven` | 第一个保本点附近的利润率 / 成本利润率 / 推广回报率（**小数**：0.05 = 5%） |

### 热力图分析

`total / positiveCount / profitMax / profitMin / positiveRange{x:[min,max],y:[min,max]} / axes / byX / byY`。

- 每个 cell 是 `[x, y, profit]`；利润是**整数**近似（热力图本来只显示整数）。
- `byY`：固定 y 时，哪个 x 最优；`byX`：固定 x 时，哪个 y 最优。
- `positiveRange` 只是正利润点的轴范围，**不是每一格都盈利**；精确判断用 `positiveCount` 与 `cells`。
- 不要把热力图当精确的「率」；要精确成本利润率/利润率，用折线图序列。

## 2. 改扫描区间：`scanGraph`

在 `runtime/ops/scan-graph.js` 顶部把 `CONFIG.inputs` 改成要覆盖的值（**只写要改的**），整段传入：

```js
inputs: { 'roi-graph-start': 1, 'roi-graph-step': 0.1, 'roi-graph-end': 12 }
```

- 输入框 id 见 `readGraph.scanInputs`。写错 id → `E_UNKNOWN_INPUT`（`detail.available` 列出本页可用 id）。
- 安全阀：估算点数 > `maxPoints`(2000) → 拒绝 `E_SCAN_TOO_LARGE`，不会点。
- 点击后若站点 clamp 越界值，返回 `clamped` + 实际 `effectiveInputs`；**用实际值**。
- 等的是新 `graphFingerprint` / `publishedAt` 变化，超时 120s → `E_SCAN_TIMEOUT`，看 `toasts`。
- `CONFIG.inputs` 与当前值相同 → 返回 `unchanged:true`，不点击。

## 3. 调优闭环

1. `readReport` 找到最痛/最大的成本项（从 `tables.expense` / `costStructureList` 或 DTO）。
2. 选 1 个杠杆（一次只动一类参数）。
3. 用对应图找目标刻度：
   - 要 `成本利润率 ≥ X%`：在「成本利润率」序列中找 interpolate 到 `X/100` 的 x 值（注意序列是小数）；
   - 要「不亏」：`analysis.zeroCross[0]`，并建议留 5–10% 余量；
   - 二维组合：`analysis.byX/byY`，再看 `positiveRange`；
   - 需要更细刻度时：`scanGraph` 缩小 step，再 `readGraph`/看返回的 analysis。
4. 回参数页：`browser_navigate` → 参数页 URL → `probe` → `fillParams` → `saveParams` → `readParams` 确认 → 报告页 `readReport`。
5. 说清楚：改了什么参数（从 X 到 Y）、结果、是否达成目标；对没验证的副作用明说。

注意：

- ROI 调**高** → 广告费低 → 利润高（方向别反）。
- `analysis.atBreakEven` 的率是小数；不要写成 0.19%。
- 看得到「保本点」≠ 建议正好按保本点做；那只是下限。
- 图页里改的固定变量（如 ROI 图的 `roi-graph-salePrice`）**只是本次扫描**；不回写方案。
