# ecomplan-skill 版本记录

## 当前版本

**v2.1.0**（2026-12-17）— 工程化重写版

- 以当前站点（`window.__ecomplan` 调试接口编号 2.1.0）重新建立契约与操作层（接口编号与技能版本是两码事，数值相同只是对齐）
- 11 个页面：工作台 / 参数页 / 报告页 / 汇总 / 对比 / 6 张敏感性分析图
- 17 个主指标 + 税务区 + 三张明细表；6 张图的数据与保本点分析
- `read-state` / `read-params` / `read-report` / `read-graph` / `read-summary` / `read-compare`
- `scan-graph` 扫描与 `act` 写操作（建组 / 建方案 / 填参数 / 商品 / 赠品 / 三类支出 / 保存 / 删除）

## 与站点接口版本的关系

技能版本（本文件、`SKILL.md` frontmatter、`manifest.yaml`）与站点调试接口版本（`window.__ecomplan.version`）是独立的两个版本号：更新技能不改接口版本；站点接口升级时按 `SKILL.md` 的契约检查处理。
