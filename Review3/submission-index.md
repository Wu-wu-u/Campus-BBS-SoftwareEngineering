# Review 3 提交材料索引

## 当前材料

| 材料 | 用途 |
|---|---|
| [原型源码](../assets/UI原型/index.html) | 可交互校园讨论区原型；使用者与管理者均为本地演示状态 |
| [演示指南](demo-guide.md) | 本地启动、建议演示顺序、数据重置和能力边界 |
| [工程设计](engineering-design.md) | 角色流程、功能规则、管理状态转换、写入失败和 B/S 接入边界 |
| [场景样例目录](scenario-catalog.md) | 14 条校园样例、七类场景与新增验证说明 |
| [需求追溯](requirements-traceability.md) | 临时原型需求—场景—测试映射；正式编号仍待团队确认 |
| [测试计划与用例](test-plan-and-cases.md) | 复现步骤、用例编号和执行方式 |
| [测试总结](test-summary.md) | 按独立轮次记录结果、环境、边界和未执行项 |
| [浏览器验收](browser-regression.md) | 40 项可复跑用例，含场景样例、失败恢复、草稿、触控和键盘 |
| [性能与连续操作冒烟](performance-stability.md) | 当前 14 条样例版十分钟/791 轮结果、交互 p95、源码哈希及测试边界 |
| [可复现数据层测试](tests/README.md) | Node.js 无额外依赖的 20 项单元/回归与执行说明；GitHub Actions 已配置 |
| [缺陷记录](defect-log.md) | 缺陷严重度、复现、修复提交与回归结果 |
| [SonarQube 分析记录](sonarqube-analysis.md) | 本机历史扫描数据与当前 SonarQube Cloud 网站待执行状态分开记录 |
| [AI 使用说明](ai-usage.md) | AI 参与环节、人工核验和对话材料整理方式 |
| [AI 对话摘要](ai-conversation-notes.md) | 关键决策摘要；不是原始逐字记录 |
| [Review 3 演示稿](https://chatgpt.com/space/page_4091eefc49288191a46191cee5ff3793) | 20 页工程汇报，含使用者与管理者原型截图、人体工程学、草稿恢复、设计测试巧思及最新回归结果 |

## 提交前团队确认

- 将临时原型需求编号映射到团队批准的需求编号。
- 确认适用的安全评分组别。
- 按用户要求，后续使用 SonarQube Cloud 网站。历史本机扫描已归档，最新人体工程学改版的网站扫描仍待浏览器连接恢复与项目访问。
- 数据层 20/20、三浏览器 40/40 与既有连续操作证据已归档。若助教另有长稳时长或性能门槛，按指定条件复跑。
- 确认课程是否要 AI 使用说明、整理摘要或完整原始对话导出；按 [AI 使用说明](ai-usage.md) 分开整理。
- 按课程要求打包并由团队在 Review 前发送给助教归档。
