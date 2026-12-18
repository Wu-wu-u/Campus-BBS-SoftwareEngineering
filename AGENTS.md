# AGENTS.md — 本仓库 AI 会话开发规范

所有参与本仓库的 AI 会话（Codex / ChatGPT 等）必须遵守以下规则。开始工作前先读 [Review3/README.md](Review3/README.md) 和本次需要改动的具体文件，不要重读整套 PPT 和全部代码。

## 硬性规则

1. 不因单个任务受阻而终止整个项目；记录阻塞后继续可独立推进的工作。
2. 不重复询问用户已明确授权的事项。
3. 不重复读取已提取并归档的课程资料。
4. 不覆盖其他组员的工作；不强制推送（`--force` 仅限回退本会话自己的误推）。
5. 不使用虚假数据冒充测试结果；测试、扫描必须实际执行并记录被测 commit 与环境。
6. 不把本地修改等同于远端交付；推送后核对远端分支与 CI。
7. 不允许多个 Agent 同时修改同一文件而缺少协调。
8. 不为追求质量指标而引入无意义的复杂设计。
9. 每个独立模块完成后及时 commit（Conventional Commits）。
10. 会话结束前必须更新 [Review3/PROGRESS.md](Review3/PROGRESS.md) 与 [Review3/HANDOFF.md](Review3/HANDOFF.md)。
11. 所有需求完成并经过验证后，才可宣布项目完成。
12. 文档、PPT、README 和交付说明使用直接、具体的工程表达；不使用防御性语言、空泛免责声明、过度保留或面向 AI 的过程话术。

## 状态闭环

不能统一标记为"已完成"，须区分：已制定计划 → 已实现 → 已通过本地测试 → 已通过审查 → 已本地 Commit → 已 Push → 已验证远端/CI → 最终交付。

## 提交规范

- 前缀：`feat` / `fix` / `test` / `docs` / `build` / `style` / `chore`。
- 提交前运行 `git diff --check` 与相关测试。
- 不提交凭证、令牌、真实个人信息或机器路径。

## 分支

- Review 3 工作位于 `review3` 分支；`review2-system-design` 只保留 Review 2 内容；`main` 为已合并主线。
- 未经授权不合并到 `main`，不 `push --force`。
