# Review 3 提交材料索引

## 可交付材料

| 材料 | 内容与当前边界 |
|---|---|
| [交互原型](../assets/UI原型/index.html) | 本地使用者与管理者演示；账号切换不构成真实认证 |
| [演示指南](demo-guide.md) | 启动、主要路径、重置和本地状态说明 |
| [原型展示截图](showcase-evidence.md) | 可复现的最终界面截图与对应真实交互脚本 |
| [工程设计](engineering-design.md) | 功能规则、匿名、交互、失败恢复、服务端接入界限 |
| [积分与数据库设计](points-and-database.md) / [SQL 草案](schema.sql) | 双类积分、事务、关系约束与迁移检查；尚未运行 PostgreSQL |
| [Review 1/2 承诺与 Lab 核对](rubric-and-commitment-audit.md) | 逐项评估已演示、未实现及变更需求 |
| [需求追溯](requirements-traceability.md) / [场景目录](scenario-catalog.md) | 原型行为与用例、18 条基础样例及扩展演示 |
| [测试运行说明](tests/README.md) / [浏览器验收](browser-regression.md) | 可复跑 Node 和 Playwright 用例；历史基线三浏览器各 60/60、Node 30/30；本轮 Chromium 新增用例 61 单独通过 |
| [测试计划](test-plan-and-cases.md) / [测试总结](test-summary.md) / [缺陷记录](defect-log.md) | 判定标准、不同代码轮次的结果及修复证据 |
| [性能与稳定性](performance-stability.md) | 早前代码版本的单浏览器连续操作；非新增功能的性能证明 |
| [SonarQube 记录](sonarqube-analysis.md) | 本机历史扫描与未执行的 Cloud 网站扫描分开记录 |
| [质量工具试跑](quality-results/quality-report.md) / [结果截图](screenshots/quality/quality-tools-summary.png) | Semgrep OSS、ESLint、CodeQL CLI + JavaScript Queries 实测通过，CodeQL 0 findings；Qodana/Snyk 未纳入本地复跑链路 |
| [全项质量提升登记](quality-improvement-register.md) | 系统功能、界面、安全、可靠性、代码、注释、帮助、单元/功能/性能/稳定性、总结和缺陷管理统一状态与下一步 |
| [AI 使用说明](ai-usage.md) / [对话摘要](ai-conversation-notes.md) | AI 范围和核验；摘要不替代原始历史 |
| [AI 对话历史提交说明](ai-transcript-submission.md) | 原始导出、阅读索引及脱敏口径；目前仍待平台导出 |
| [Review 3 展示稿](https://chatgpt.com/space/page_4091eefc49288191a46191cee5ff3793) | 最终成果展示，交付前逐页核对截图与最新测试数据 |
| [Lab 检查点审计](lab-checkpoint-audit.md) | 15 个评分检查点、过程要求、当前证据和缺口 |
| [最终成果 PPTX](Review3-原型与测试-最终成果.pptx) | 本地可提交的最终成果演示稿（16 页，含截图、图表和 Lab 检查点闭环页），由 [generate_deck.py](generate_deck.py) 可复现生成 |
| [演示 GIF](screenshots/campus-bbs-demo.gif) | 光标标注的 8 帧流程演示（约 395 KiB），由 [capture_demo_gif.py](tests/capture_demo_gif.py) 可复现生成 |

## 工程管理文件

| 文件 | 作用 |
|---|---|
| [AGENTS.md](../AGENTS.md) | 所有 AI 会话必须遵守的开发规范与状态闭环 |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | 分支、提交信息与推送约定 |
| [PLAN.md](PLAN.md) | 总体计划与里程碑状态 |
| [REQUIREMENTS.md](REQUIREMENTS.md) | 课程要求与得分点 → 证据追踪 |
| [TASKS.md](TASKS.md) | 任务编号、依赖、状态与证据 |
| [PROGRESS.md](PROGRESS.md) | 实际进度、阻塞与未验证边界 |
| [HANDOFF.md](HANDOFF.md) | 新会话最小上下文（省 token 入口） |
| [DECISIONS.md](DECISIONS.md) | 技术决策及理由 |
| [ACCEPTANCE.md](ACCEPTANCE.md) | 验收标准与实际证据 |
| [.github/pull_request_template.md](../.github/pull_request_template.md) | PR 检查清单 |

## 提交前核对

- Lab 原型、测试各项及 PPT 第 5、9、11、13 页的映射见[逐项审计](rubric-and-commitment-audit.md)。Lab 的 Group 2/3 分值合计存在 105/100 的模板矛盾，记录原样，不自定权重。
- 真实登录、封禁、审计追溯、HTTP API、数据库事务与 Review 1/2 并发指标尚无运行证据。SQL 是设计草案，不能作为可运行系统提交。
- 后续功能变化后，应以同一源码重跑相应浏览器和 Node 测试、更新截图及 SonarQube Cloud；历史扫描不能代表新代码。Cloud 项目和认证尚无可用结果。
- 课程 PPT 第 13 页要求**完整 Git 仓库和历史、Markdown 文档、AI 使用说明及 AI 对话历史数据**。当前有说明和摘要，原始聊天记录尚需从平台导出并独立归档；不能把摘要写成原件。
- Review 3 材料须按课程 PPT 第 5 页要求提前发送助教留档；本仓库尚无已发送证据。
