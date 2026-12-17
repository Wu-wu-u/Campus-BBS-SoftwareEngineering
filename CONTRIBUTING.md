# 贡献与协作约定

## 分支

- `main`：已合并的交付主线。
- `review2-system-design`：Review 2 交付。
- `review3`：Review 3 原型与测试。

## 提交信息

采用 Conventional Commits：`type(scope): 描述`，type 取 `feat` / `fix` / `test` / `docs` / `build` / `style` / `chore`。

## 提交前

1. `git diff --check` 无空白错误。
2. 运行相关测试（见 `Review3/tests/README.md`）。
3. 不提交机密、令牌或机器路径。

## 提交后

- 推送前确认目标分支正确。
- 推送后核对远端分支与 CI 状态。
- 禁止无协调的 `--force`；误推本会话提交时可用 `--force-with-lease` 回退并说明。

## AI 协作

遵循根目录 [AGENTS.md](AGENTS.md)；跨会话上下文以 [Review3/HANDOFF.md](Review3/HANDOFF.md) 为准。
