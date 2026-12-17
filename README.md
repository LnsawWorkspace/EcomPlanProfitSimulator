# 全场景单品推演（EcomPlanProfitSimulator）

> **先做测算，再做决定。**

一个电商**单品利润沙盘**：把售价、付款单量、三段退款率、推广 ROI、商品/赠品成本、各类支出拆清楚，算出一个 SKU 在一个具体场景下「到底赚不赚钱」。

- 在线体验：<https://www.lnsaw.com> →「开启推演」
- 推演应用：<https://ecomplanprofitsimulator.lnsaw.com/page/workbench/workbench.html>
- 纯前端 + 浏览器 IndexedDB，无后端、无登录、无 HTTP API

## 能做什么

- **方案管理**：数据空间 → 方案组 → 方案；一个方案 = 一个 SKU × 一个具体场景/渠道
- **参数录入**：售价、付款单量、三段退款率、商品/赠品、每单支出、部分订单支出、固定支出、推广 ROI、进项/销项税率、回收率
- **利润报告**：17 项主指标、税务区（增值税 / 15%、30% 调增 / 所得税参考）、3 张明细表、瀑布图与成本结构
- **6 张敏感性分析图**：ROI / 售价 / 单量 曲线，售价×单量、ROI×售价、ROI×单量 热力图；附保本点、盈利区间、极值分析
- **方案汇总与对比**：同一数据空间内跨组选择方案，生成加权汇总报告或并排对比
- **AI 友好**：`window.__ecomplan` 只读接口 + 配套技能包（详见下文）

> 推演是**理论 / 理想情况下的利润测算**，供定价与经营决策参考，不代表实际收益；真实投入请以业务数据验证。

## 本地预览

直接双击 `index.html`（`file://`）会被浏览器限制（ES Modules、fetch、IndexedDB 不可用），请用仓库自带的 HTTPS 静态服务：

- **Windows**：双击 `启动本地服务.bat`（需要 Node.js）
- 命令行：`node serve.js`（可加端口，如 `node serve.js 9000`）

默认打开 `https://127.0.0.1:8787/index.html`；首次启动会生成自签名证书 `certs/localhost.pfx`：

- 浏览器提示「不安全」时，走 **高级 → 继续前往** 即可；
- 想彻底去掉提示：双击 `信任本地证书.bat`（装到当前用户受信任根，重启浏览器生效）；
- `certs/` 已列入 `.gitignore`，不会提交私钥。

说明：服务只监听本机，关闭窗口即停止；默认端口被占用会自动往后找；**不同端口 = 不同的 IndexedDB 数据空间**，想保留同一份数据请固定端口。

## 项目结构

| 路径 | 内容 |
|---|---|
| `index.html` | 官网首页（先做测算，再做决定） |
| `page/` | 前端页面：工作台、参数页、报告、汇总、对比、6 张分析图、共用的调试接口 `ecomplanDebug.js` |
| `domain/` | 领域模型（方案参数、成本项、退款、报告实体） |
| `service/` | 计算内核 `SimulationCore.js`（Decimal 精度） |
| `repository/` | IndexedDB 数据层 |
| `infrastructure/` | 通用工具（Decimal / 格式化等） |
| `ecomplan-skill/dev/` | **技能工程**：源码、契约、测试、构建工具与发布工具 |
| `ecomplan-skill/dist/` | **技能发布包**：SkillHub 上架的干净版本（只含运行所需文件） |
| `AIREADME.md` | 给 AI 代理的站点契约（数据模型、口径、接口） |
| `llms.txt` | 站点 AI 索引 |
| `serve.js` | 本地 HTTPS 预览服务 |

## 给 AI / 技能

- **站点契约**：[AIREADME.md](./AIREADME.md) —— 数据模型、参数语义、计算口径、`window.__ecomplan` 只读接口、页面清单、操作流程
- **AI 索引**：[llms.txt](./llms.txt)
- **技能发布版**：[ecomplan-skill/dist/SKILL.md](./ecomplan-skill/dist/SKILL.md)（版本 2.1.0）
  - 流程：`ecomplan-skill/dist/workflows/`
  - 口径：`ecomplan-skill/dist/references/`
- 运行时：`ecomplan-skill/dist/runtime/ecomplan.js`（装到页面后是 `window.__ec`，API 见 `references/api.md`）
- **技能工程**：`ecomplan-skill/dev/`（工程源码，开发/测试用，不对外做入口）
- `window.__ecomplan.version` 是站点调试接口的内部编号（当前 2.1.0），**和技能版本是两码事**；说明见 `page/ecomplanDebug.js`

## 技术

- 纯前端、原生 ES Modules、**无构建步骤**
- 浏览器 **IndexedDB** 存数据
- **D3** 绘制 6 张敏感性分析图
- 计算用高精度 Decimal 实现，见 `service/SimulationCore.js`

## 许可

[MIT License](./LICENSE)
