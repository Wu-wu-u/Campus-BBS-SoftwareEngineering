# 管理员测试配置说明

本文件只说明需要仓库管理员或项目管理员完成的检查。学生本地已经完成的测试不需要管理员重复配置。

## 已完成的本地测试

以下结果可以直接复跑：

- Node 数据层与可访问性测试：35/35
- Playwright Chromium、Edge、Firefox：各 68/68
- Semgrep OSS：168 条规则，0 findings
- ESLint：0 errors，0 warnings
- CodeQL CLI：201 条规则，0 findings
- GitHub Actions `Prototype checks`：数据回归和浏览器回归成功
- MuMu 已连接到 `127.0.0.1:16384`，设备分辨率 1080×1920；当前设备没有可用浏览器包，因此没有把 MuMu 写成已完成网页回归。390px 窄屏证据来自 Playwright。

## SonarQube

SonarQube 保留在交付中。Semgrep、ESLint 和 CodeQL 能补充 JavaScript 规则与安全数据流检查，但不能替代 SonarQube Quality Gate，因此不能删除 SonarQube 记录。

本机 Java 已安装：`D:\android-sdk\jdk-17\jdk-17\bin\java.exe`。当前机器没有运行中的 SonarQube 服务，仓库中保存的是历史 Community Build 扫描结果。历史结果不能写成当前提交的新扫描。

### 管理员配置 SonarQube Cloud

1. 在 SonarQube Cloud 创建或授权 GitHub 项目。
2. 在仓库 `Settings → Secrets and variables → Actions` 添加：
   - `SONAR_TOKEN`
   - `SONAR_ORGANIZATION`
   - `SONAR_PROJECT_KEY`
3. 确认 `.github/workflows/sonarcloud.yml` 已启用，并在 `review3` 分支重新运行工作流。
4. 检查项目页面的提交 SHA、Quality Gate、Bugs、Vulnerabilities、Code Smells 和覆盖率。
5. 将项目 URL、扫描提交 SHA、门禁结果和截图补充到 `sonarqube-analysis.md` 与 `quality-results/`。

### 管理员配置本地 Community Build

1. 安装 Java 17 或更高版本，并下载 SonarQube Community Build 与 SonarScanner。
2. 启动本机 SonarQube 服务，确认 `http://127.0.0.1:9000` 可访问。
3. 在仓库根目录设置 `SONAR_TOKEN` 和 `SONAR_HOST_URL=http://127.0.0.1:9000`。
4. 运行：

```powershell
powershell -File Review3/run-sonar.ps1
```

5. 记录服务版本、扫描器版本、提交 SHA、Quality Gate 和问题数量；不要把 token 写进命令历史或仓库。

## 其他管理员级检查

- 如果课程要求真实并发性能，使用服务器或压测环境执行 50 人浏览、10 人发布等目标，并保存原始日志。
- 如果课程要求后端安全验收，部署 API、数据库和 RBAC 后执行越权、会话撤权、CSRF、限流和审计测试。
- 如果课程要求平台原始 AI 对话，使用平台导出功能获取原始文件；仓库中的说明和摘要不能替代原始导出。
