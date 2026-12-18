# Review 3 任务清单

| ID | 任务 | 状态 | 依赖 | 证据 |
|---|---|---|---|---|
| T-01 | 交互原型（信息流 / 搜索 / 发帖 / 回复 / 收藏 / 举报 / 管理） | 完成 | — | index.html + 浏览器回归 |
| T-02 | 校园文化建设（投票 / 赞踩 / 积分 / 公益目标） | 完成 | T-01 | culture.js + 用例 46–52 |
| T-03 | 十大讨论榜（9 版块 3/4/3 席位） | 完成 | T-01 | 用例 44 / 55 |
| T-04 | 物品收出 / 教程 / 观影观赛楼 | 完成 | T-01 | 用例 50 / 51 |
| T-05 | 账号管理（禁言 / 恢复） | 完成 | T-01 | 用例 53 / 54 |
| T-06 | 搜索关键词高亮 | 完成 | T-01 | 用例 56 |
| T-07 | Node 数据层测试 | 完成 | T-01 | Node / 可访问性 / 账号服务 / PostgreSQL 服务端 69/69；Repository 7/7；组合 76/76 |
| T-08 | 三浏览器回归 | 完成 | T-07 | 69/69 × 3 |
| T-09 | 连续操作稳定性 | 完成 | T-08 | browser-soak-30-current.json |
| T-10 | SonarQube 质量门禁 | 本机通过；Cloud 待接入 | T-08 | sonarqube-analysis.md + sonar-current-gate.json |
| T-11 | 演示稿 + GIF | 完成 | T-02…T-06 | PPTX + campus-bbs-demo.gif |
| T-12 | AI 对话原始导出 | 待平台导出 | — | ai-transcript-submission.md |
| T-13 | 信息流排序（最新 / 最热） | 完成 | T-01 | 用例 57 |
| T-14 | 分页加载更多（每页 20） | 完成 | T-01 | 用例 25 |
| T-15 | 主楼「已编辑」标记 | 完成 | T-01 | 用例 58 |
| T-16 | 刷新（3 秒冷却 + 重读本地数据；防无限刷新） | 完成 | T-01 | 用例 60 |
| T-17 | 管理者置顶 / 加精 / 删除与恢复 | 完成 | T-01 | 用例 59 |
| T-18 | 界面徽章（置顶 / 精华）与响应式头部 | 完成 | T-17 | index.html CSS |
| T-19 | 演示控制台（业务旅程入口 / 状态说明 / 干净数据恢复） | 已实现；三浏览器当前回归包含并通过 | T-01…T-18 | index.html + browser_regression.py |
| T-20 | 帖子与回复时间显示（本地化文本 + machine-readable time） | 已实现；三浏览器当前回归包含并通过 | T-01 | index.html + browser_regression.py |
| T-21 | 无管理员权限的质量工具试跑（Semgrep / ESLint / CodeQL / Qodana / Snyk） | Semgrep/ESLint/CodeQL 已通过且 CodeQL 0 findings；Qodana/Snyk 由可复跑三工具组合覆盖 | T-10 | quality-results + screenshots/quality |
| T-23 | 可访问性与帮助结构回归 | 5/5，通过跳过链接、状态播报、表单关联、键盘、按钮替代、时间语义和帮助边界检查 | T-01 | tests/accessibility.test.cjs |
| T-24 | 治理、内容、互动与失败审计事件 | 已实现本地审计记录并通过三浏览器用例 63–68，覆盖版务、帖子、回复、收藏、赞踩、失败治理动作、本地 JSON 导出和失败结果筛选，记录动作、目标、结果、操作者和时间 | T-17/T-19 | index.html + browser_regression.py |

状态取值：完成 / 部分（注明阻塞）/ 待办。
