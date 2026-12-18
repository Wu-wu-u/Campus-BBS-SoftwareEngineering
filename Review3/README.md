# Review 3 交付说明

## 项目内容

本目录包含 Campus BBS Review 3 的单页原型、测试脚本、质量结果、截图和课程交付材料。

原型入口：`../assets/UI原型/index.html`

主要材料：

- `Review3-原型与测试-最终成果-v2.pptx`：最终汇报稿；旧文件是此前打开中的版本
- `lab-checkpoint-audit.md`：Lab 15 项检查点与证据
- `test-summary.md`：测试结果汇总
- `browser-regression.md`：浏览器回归记录
- `requirements-traceability.md`：需求追溯
- `defect-log.md`：缺陷记录
- `quality-results/`：Semgrep、ESLint、CodeQL 和质量汇总结果
- `screenshots/`：界面与质量工具截图
- `diagrams/`：功能权限、搜索流程、榜单算法、治理状态和测试证据工程图；SVG 为源图，PNG 为 PPT 发布版
- `database-design-final.md`：账号、登录会话、角色、内容、治理、审计和积分分账的最终数据库设计

## 本地运行

在仓库根目录执行：

```powershell
node --test Review3/tests/storage.test.cjs Review3/tests/culture.test.cjs Review3/tests/accessibility.test.cjs
python Review3/tests/browser_regression.py -q
```

浏览器回归默认使用 Chromium。设置 `REVIEW3_BROWSER=edge` 或 `REVIEW3_BROWSER=firefox` 可以复跑其他浏览器。

原型数据保存在浏览器 localStorage 中。演示控制台可以恢复干净样例数据；这不是后端数据库，也不提供真实登录和权限控制。

## 当前结果

- Node 数据层与可访问性测试：35/35
- Chromium、Edge、Firefox：各 68/68
- Semgrep：168 条规则，0 findings
- ESLint：0 errors，0 warnings
- CodeQL：201 条规则，0 findings

真实登录、服务端 RBAC、数据库事务、正式并发负载和生产部署不属于这个单页原型的运行范围。
