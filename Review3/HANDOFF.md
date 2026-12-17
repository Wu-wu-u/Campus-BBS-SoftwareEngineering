# HANDOFF — 新会话最小上下文

接手本任务时只读本文件 + 需要改动的具体文件，不要重读整套 PPT 或全部代码。

## 一句话

校园 BBS 的 Review 3 交付：本地交互原型 + 分层测试 + 质量门禁 + 课程材料，代码在 `review3` 分支。

## 关键路径

- 原型：`assets/UI原型/index.html`（内联 JS + `assets/UI原型/culture.js` 规则层）。
- 测试：`node --test Review3/tests/storage.test.cjs Review3/tests/culture.test.cjs Review3/tests/accessibility.test.cjs`（35）；
  `python Review3/tests/browser_regression.py`（67 × chromium / edge / firefox）。
- 材料索引：[submission-index.md](submission-index.md)。

## 已完成 / 阻塞

见 [PROGRESS.md](PROGRESS.md)。当前源码三浏览器回归均为 67/67；最近审计导出切片提交为 `bc7497b`，本地 SHA 与 `origin/review3` 一致，Prototype checks 已通过。

## 决策与规则

见 [DECISIONS.md](DECISIONS.md)、[engineering-design.md](engineering-design.md)。

## 提交

- 分支 `review3`；Conventional Commits；提交前 `git diff --check` + 相关测试。
- 未经授权不 `push --force`、不合并 `main`。
- 演示控制台入口为顶部“演示控制台”；从管理者台返回后会同步顶部入口状态。恢复按钮会清除本机原型 key，随后由种子数据重新渲染。
- 帖子与回复的 `createdAt` 已在信息流、详情和楼层显示；测试用例 62 验证 `<time datetime>`。
- 质量工具试跑结果在 `quality-results/quality-report.md`：Semgrep、ESLint、CodeQL CLI + JavaScript Queries 均已实际通过，CodeQL 结果为 0 findings；Qodana 需要 Docker，Snyk 需要其 CLI/服务链路，截图为 `screenshots/quality/quality-tools-summary.png`。
- 最近远端提交 `038c595`；最近一次代码提交 `bc7497b` 的 Prototype checks 已通过；SonarQube Cloud 当前失败是 `sonar.projectKey` / `sonar.organization` 为空，待团队配置后重跑，不要误判为原型回归失败。
