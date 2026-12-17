# 本地质量工具试跑记录

执行日期：2026-12-18。被测分支：`review3`。本记录区分实际通过、工具阻塞和历史证据。

## 结果总览

| 工具 | 结果 | 实际情况 |
|---|---|---|
| Semgrep OSS 1.189.0 | 通过 | 扫描 47 个 Git 跟踪文件，运行 91 条规则，0 findings，0 blocking findings。 |
| ESLint | 通过 | 对 `assets/UI原型/culture.js` 执行，0 errors、0 warnings；使用 Node `module` 全局声明。 |
| CodeQL CLI 2.27.7 | 部分完成 | 通过分段下载并校验 SHA-256；CLI 可运行，JavaScript 数据库成功建立；便携包未附带可发现的查询包，因此未生成规则分析结果。 |
| 本地 SonarQube Community | 历史证据 | 仓库已有本机扫描 PASS 记录，但当前机器未发现可直接运行的本地服务或 Java；不能把历史结果当成本轮新扫描。 |
| Qodana | 未完成 | 本机没有 Docker；尝试的 npm CLI 包不存在，未产生扫描结果。云端运行仍需 Token/项目配置。 |
| Snyk | 未完成 | 尝试通过 npx 获取 CLI，但下载长时间无响应；即使 CLI 可运行，云端代码扫描通常仍需账号和仓库集成。 |

## 可交付结论

当前最可复跑的无管理员方案是 Semgrep OSS + ESLint。它们可以作为本轮代码质量的新增证据，但不等价于 SonarQube Quality Gate，也不证明真实服务端安全。

Semgrep JSON 原始结果见 `semgrep.json`，ESLint JSON 原始结果见 `eslint-culture.json`。CodeQL 的数据库目录仅用于本地验证，不纳入版本库；查询包缺失是当前分析边界。结果截图见 `../screenshots/quality/quality-tools-summary.png`。
