# 校园讨论区（Campus BBS）

软件工程课程项目：一个面向校园日常的论坛原型，覆盖使用者与管理者双角色，从发帖、搜索、讨论到内容治理的完整闭环。

## 目录结构

| 路径 | 内容 |
|---|---|
| `assets/UI原型/` | 交互原型（单页 `index.html` + 规则层 `culture.js`） |
| `Review3/` | Review 3 交付材料：测试、文档、截图、PPTX、SonarQube 记录 |
| `Review3/tests/` | Node 数据层测试 + Playwright 浏览器回归 |
| `Review3/screenshots/` | 界面截图与演示 GIF |
| `需求分析.md` / `系统设计.md` / `项目计划.md` | Review 1 / 2 文档 |
| `.github/workflows/` | CI：数据层回归 + 浏览器回归 + SonarQube Cloud |

## 快速开始

```powershell
# 启动本地演示（静态页面）
python -m http.server 8000
# 打开 http://127.0.0.1:8000/assets/UI原型/index.html

# 运行测试
node --test Review3/tests/storage.test.cjs Review3/tests/culture.test.cjs
python Review3/tests/browser_regression.py            # 默认 Chromium
$env:REVIEW3_BROWSER='edge'; python Review3/tests/browser_regression.py
$env:REVIEW3_BROWSER='firefox'; python Review3/tests/browser_regression.py
```

## Review 3 交付物

入口见 [Review3/submission-index.md](Review3/submission-index.md)；新会话接手请先读 [Review3/HANDOFF.md](Review3/HANDOFF.md)。

## 分支

- `main`：已合并主线
- `review2-system-design`：Review 2
- `review3`：Review 3 原型与测试（当前）

## 协作规范

AI 会话遵循 [AGENTS.md](AGENTS.md)；提交与推送约定见 [CONTRIBUTING.md](CONTRIBUTING.md)。
