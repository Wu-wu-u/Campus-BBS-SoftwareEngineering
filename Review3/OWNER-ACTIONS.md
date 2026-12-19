# 仓库所有者行动清单

这份清单只列仓库所有者或项目管理员需要完成的事项。Review3 的代码、文档、测试脚本、演示材料和本地质量检查已经在仓库中完成，仓库所有者不需要重新编写代码或重复运行本地测试。

## 必须确认的事项

### 1. 确认最终分支和提交

- 确认 `review3` 分支指向提交 `88a55dd94daca2365c8f65041a85347a817fdd4e`。
- 确认最终 PPT 为 `Review3/Review3-原型与测试-最终成果-v24.pptx`。
- 确认 `Review3/PROGRESS.md`、`Review3/HANDOFF.md`、`Review3/ADMIN-TESTING.md` 和本文件已纳入提交材料。

### 2. 确认仓库权限和 GitHub Actions

- 确认 `review3` 分支可以正常查看和下载。
- 确认 `.github/workflows/prototype-checks.yml` 允许在最终提交上运行。
- 如果课程要求保护分支，再由仓库所有者设置分支保护、合并权限和必需检查项。

### 3. 配置 SonarQube Cloud（课程要求使用时）

在 GitHub 仓库的 `Settings → Secrets and variables → Actions` 添加：

- `SONAR_TOKEN`
- `SONAR_ORGANIZATION`
- `SONAR_PROJECT_KEY`

然后在 `review3` 分支重新运行 `SonarQube Cloud` 工作流，记录项目 URL、扫描提交 SHA、Quality Gate、Bugs、Vulnerabilities、Code Smells 和覆盖率。结果写入 `Review3/sonarqube-analysis.md`，并保存真实扫描截图。

SonarQube Cloud 不配置时，不影响仓库内已经完成的 Node、Playwright、Semgrep、ESLint 和 CodeQL 结果；它只会使 SonarQube 工作流保持失败。

## 按课程要求选择的事项

以下工作只有课程或部署环境明确要求时才需要仓库所有者安排：

- 在真实服务器或压测环境执行规定的并发性能测试，并保存原始日志；
- 部署真实 PostgreSQL、数据库备份和恢复环境；
- 接入学校统一身份认证、邮件投递、TLS 和生产密钥；
- 设定审计日志留存周期、备份位置、告警接收人和管理员值班流程；
- 使用真实手机、屏幕阅读器或其他指定设备进行人工验收；
- 从平台导出课程要求的原始 AI 对话记录，并按课程要求归档。

这些属于环境、账号或课程管理工作，不能由仓库代码提交代替。当前 Review3 原型已经把角色来源、权限矩阵、管理员初始化顺序、审计字段和接口协议写入 `server/README.md`，仓库所有者只需在实际部署时填写对应环境值。

## 不需要仓库所有者重复做的事项

- 不需要重新实现登录、密码找回、会话撤销、失败锁定、MFA、RBAC、账号限制、申诉、审计、举报、私信、屏蔽、数据导出或注销；
- 不需要重新执行本地 Node 测试和 Chromium 回归，除非代码发生变化；当前证据为 Node 76/76、Chromium 69/69；
- 不需要把虚构校园身份数据替换成真实学生信息；演示数据已经明确标注为虚构数据；
- 不需要把 PostgreSQL、校园统一认证或生产审计写成已经运行的结果；部署前只需按课程要求选择是否安排对应环境验收。

## 建议的最终检查顺序

1. 打开 `review3` 分支并核对最终 SHA；
2. 下载 PPT 和 Review3 文档，确认提交材料完整；
3. 检查 Prototype checks；
4. 课程要求 SonarQube 时配置三个 Actions Secret 并重跑扫描；
5. 按课程要求补充真实扫描截图或环境测试日志；
6. 将最终仓库链接、PPT 和必要的测试证据提交给教师或助教。
