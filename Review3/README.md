# Review 3 交付说明

## 项目内容

本目录包含 Campus BBS Review 3 的单页原型、测试脚本、质量结果、截图和课程交付材料。

原型入口：`../assets/UI原型/index.html`

主要材料：

- `Review3-原型与测试-最终成果-v23.pptx`：最终汇报稿
- `Review3/server/campus-sso-mapping.example.json`：校园 OIDC 字段与角色映射样例（虚构地址，仅用于演示接入约定）
- `lab-checkpoint-audit.md`：Lab 15 项检查点与证据
- `test-summary.md`：测试结果汇总
- `browser-regression.md`：浏览器回归记录
- `requirements-traceability.md`：需求追溯
- `defect-log.md`：缺陷记录
- `quality-results/`：Semgrep、ESLint、CodeQL 和质量汇总结果
- `screenshots/`：界面与质量工具截图
- `diagrams/`：功能权限、搜索流程、榜单算法、治理状态和测试证据工程图；SVG 为源图，PNG 为 PPT 发布版
- `database-design-final.md`：账号、登录会话、角色、内容、治理、审计和积分分账的最终数据库设计
- `SOCIAL-SAFETY.md`：举报、隐私、骚扰、证据保全和管理员监督清单
- `MEDIA-PRIVACY.md`：截图元数据检查、虚构数据规则和展示媒体来源标记
- 仓库所有者权限说明：仓库内代码和工作流已经完成；只有 GitHub / SonarQube Cloud / 生产环境的组织级设置需要仓库所有者决定是否启用

## 本地运行

在仓库根目录执行：

```powershell
node --test Review3/tests/storage.test.cjs Review3/tests/culture.test.cjs Review3/tests/accessibility.test.cjs
python Review3/tests/browser_regression.py -q
```

浏览器回归默认使用 Chromium。设置 `REVIEW3_BROWSER=edge` 或 `REVIEW3_BROWSER=firefox` 可以复跑其他浏览器。

单页演示数据保存在浏览器 localStorage 中；账号服务原型位于 `Review3/server/`，提供密码哈希、会话、RBAC、失败锁定、申诉和审计。两种运行模式分别用于前端交互演示和服务端认证验证。

## 当前结果

- Node 数据层、可访问性、账号服务和 PostgreSQL 服务端测试：68/68；PostgreSQL Repository：7/7；组合 Node 测试：75/75
- Chromium、Edge、Firefox：各 69/69
- `?server=1`：密码登录、会话、角色、失败锁定、申诉、账号限制 / 恢复和服务端 JSON 持久化演示
- Semgrep：168 条规则，0 findings
- ESLint：0 errors，0 warnings
- CodeQL：201 条规则，0 findings

单页模式不直接依赖账号服务；需要验证登录、会话和接口授权时运行 `node Review3/server/auth-service.cjs`，具体接口和测试见 `Review3/server/README.md`。PostgreSQL 事务、正式并发负载和生产部署按数据库设计文件执行。
