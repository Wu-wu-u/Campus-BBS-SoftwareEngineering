# Review 3 计划

## 目标

完成「原型系统与测试」交付：交互原型 + 分层测试 + 代码质量门禁 + 课程提交材料。

## 范围

- 交互原型：单页 HTML + `culture.js` 规则层，本地演示使用者 / 管理者双角色。
- 测试：Node 数据层与可访问性 35 + Playwright 浏览器回归 67（Chromium / Edge / Firefox）。
- 质量：本地 Semgrep / ESLint / CodeQL 静态分析；SonarQube Cloud 作为可选团队门禁。
- 材料：演示稿（PPTX）、演示 GIF、需求追溯、缺陷、AI 使用说明与对话历史。

## 里程碑与状态

| 里程碑 | 状态 |
|---|---|
| 原型功能（信息流 / 搜索高亮 / 发帖 / 回复 / 收藏 / 举报 / 管理 / 投票 / 积分 / 十大 / 物品 / 教程 / 直播楼 / 账号禁言） | 已完成 |
| 测试体系（数据层 + 可访问性 + 三浏览器 69 项回归 + 连续操作） | 已完成 |
| SonarQube 质量门禁 | 本机历史通过；Cloud 待接入 |
| 交付材料（PPTX / GIF / 文档） | 已完成 |

## 未完成（外部依赖）

- SonarQube Cloud 网站扫描：需组织名 + 项目键 + SONAR_TOKEN。
- 真实手机触摸 / 多人并发 / 小时级长稳：单机环境无法验证。

详见 [TASKS.md](TASKS.md) 与 [PROGRESS.md](PROGRESS.md)。
