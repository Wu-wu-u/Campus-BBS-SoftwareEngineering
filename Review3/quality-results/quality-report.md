# 本地质量工具试跑记录

执行日期：2026-12-18。被测分支：`review3`。本记录区分实际通过、工具阻塞和历史证据。

## 结果总览

| 工具 | 结果 | 实际情况 |
|---|---|---|
| Semgrep OSS 1.189.0 | 通过 | 扫描 132 个 Git 跟踪文件，运行 168 条规则，0 findings，0 blocking findings。 |
| ESLint | 通过 | 对 `assets/UI原型/culture.js` 执行，0 errors、0 warnings；使用 Node `module` 全局声明。 |
| CodeQL CLI 2.27.7 + JavaScript Queries 2.5.2 | 通过 | CLI 分段下载和 SHA-256 校验通过；扫描 7 个 JS/TS 文件与 2 个 GitHub Actions 文件，加载 201 条规则，0 findings。 |
| 本地 SonarQube Community | 历史证据 | Java 17 位于 `D:\android-sdk\jdk-17\jdk-17\bin\java.exe`；当前机器未运行 SonarQube 服务，仓库保留历史 Community Build 扫描结果，不能把历史结果当成本轮新扫描。 |
| Qodana | 未完成 | 本机没有 Docker；尝试的 npm CLI 包不存在，未产生扫描结果。云端运行仍需 Token/项目配置。 |
| Snyk | 未完成 | 尝试通过 npx 获取 CLI，但下载长时间无响应；即使 CLI 可运行，云端代码扫描通常仍需账号和仓库集成。 |

## 可交付结论

当前可复跑的无管理员方案是 Semgrep OSS + ESLint + CodeQL CLI。三者分别覆盖规则扫描、JavaScript 风格与静态安全数据流分析；它们不等价于 SonarQube Quality Gate，也不证明真实服务端安全。

Semgrep JSON 原始结果见 `semgrep.json`，ESLint JSON 原始结果见 `eslint-culture.json`，CodeQL SARIF 原始结果见 `codeql.sarif`。CodeQL 数据库目录仅用于本地验证，不纳入版本库。结果截图见 `../screenshots/quality/quality-tools-summary.png`。
