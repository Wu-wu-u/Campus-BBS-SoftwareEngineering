# SonarQube 静态分析记录

后续检测按用户要求使用 [SonarQube Cloud 网站](https://sonarcloud.io)。Cloud 网站扫描需要从已授权项目提供 `SONAR_TOKEN`、`SONAR_ORGANIZATION`、`SONAR_PROJECT_KEY`；当前没有 Cloud 项目授权，因此**尚未取得网站扫描结果**，不虚报 PASS。

作为当前代码的静态分析证据，2026-12-17 在本机 SonarQube Community Build **26.12.0.136340** 上对最新提交 `b24da53` 重新扫描，6 条质量门禁全部通过。本机扫描不能代替 Cloud 网站结果，两者在下方分开记录。

## 当前代码扫描（本机 Community Build，提交 `b24da53`）

| 指标 | 值 |
|---|---|
| 被测提交 | `b24da53` |
| Bugs | 0 |
| Vulnerabilities | 0 |
| Code Smells | 0 |
| Security Hotspots | 0 |
| 重复行比例 | 0.0% |
| 非注释代码行 | 3037 |
| Quality Gate | OK（6 条条件全部通过，含 bugs/vulnerabilities/code_smells/重复率） |
| 覆盖率 | 未导入 |

结构化证据见 [sonar-current-gate.json](sonar-current-gate.json)、[sonar-current-measures.json](sonar-current-measures.json)、[sonar-current-issues.json](sonar-current-issues.json)（历史两条 `javascript:S2245` 均为 CLOSED / FIXED）。

## 实际执行结果（历史）

工程改版提交 `2e0031e` 已另行复扫。Bugs、Vulnerabilities、Code Smells、Security Hotspots 均为 0，重复率 0.0%，非注释代码 2258 行。6 条质量门禁均通过。结构化报告的 `engineering_revision` 保存本轮实际结果，下表保留首扫和首次修复复扫的历史。

日期：2026-12-17（Asia/Singapore）。使用本地 SonarQube Community Build **26.12.0.136340**、SonarScanner for NPM **5.1.0**、Temurin JDK **21.0.13.1+2** 完成首扫、修复及复扫。

早期本机分析地址曾为 `http://127.0.0.1:9000/dashboard?id=campus-bbs-review3`，仅作为本机历史记录，不是老师可访问的网站结果。历史实际指标、门禁条件和问题状态见 [结构化结果](sonar-results.json)。

| 项目 | 首扫 | 修复后复扫 |
|---|---|---|
| 被测提交 | `bc8e75b` | `c154478` |
| Bugs | 0 | 0 |
| Vulnerabilities | 2 | 0 |
| Code Smells | 0 | 0 |
| Security Hotspots | 0 | 0 |
| 重复行比例 | 0.0% | 0.0% |
| 非注释代码行 | 2243 | 2243 |
| Quality Gate | OK，但条件列表为空，不能作为验收依据 | OK；明确条件见下文 |
| 覆盖率 | 未导入 | 未导入 |

扫描范围为 `assets/UI原型/index.html`。日志确认 HTML 传感器及 JavaScript/TypeScript/CSS 传感器均执行；内联 JavaScript 中的具体规则告警也证明脚本进入分析范围。扫描不包含后端、测试脚本或仓库其他设计材料。

## 问题修复与门禁

首扫发现两条 `javascript:S2245`，位于当时 1384/1386 行：匿名显示编号在 Web Crypto 缺失或抛错时使用 `Math.random()`。尽管编号只是展示标签，本次仍移除了弱随机降级；正常路径使用 Web Crypto，降级使用首个空闲显示编号，编号碰撞通过顺序探测处理，避免随机源反复返回同值时无限循环。

修复提交：`c154478 fix(prototype): remove weak random fallback for anonymous labels`。新增随机源缺失、抛错和重复值的定向检查；Node.js 数据层回归 **16/16** 通过。复扫后两条问题均为 `CLOSED / FIXED`，没有把它们标为误报或接受风险。

首扫门禁条件为空，因此另建 `Review3 Prototype` 门禁并绑定本项目，增加整体代码条件：Bugs = 0、Vulnerabilities = 0、Code Smells = 0、重复率 ≤ 3%。服务器同时保留新增代码问题数与新增代码重复率条件；复扫实际返回的全部 6 条条件均为 OK，`ignoredConditions=false`。这套门禁没有覆盖率条件；不宣称已有覆盖率结果。

## 复跑

扫描配置：[sonar-project.properties](sonar-project.properties)。当前配置覆盖原型 HTML 与独立 `culture.js`，不会扫描图片和导出文件；旧本机结果只覆盖当时的 `index.html`。先在网站授权此 GitHub 仓库并取得实际组织键、项目键及项目分析令牌。在仓库根目录的终端会话中设置三个环境变量后执行：

```powershell
# 在当前终端环境中设置 SONAR_TOKEN、SONAR_ORGANIZATION、SONAR_PROJECT_KEY。
# 不要把真实值写进脚本、截图、提交或共享的命令历史。
powershell -File Review3/run-sonar.ps1
```

脚本固定 `@sonar/scan@5.1.0`，逐项传入配置参数。新版 NPM 扫描器不读取旧的 `project.settings` 参数，因此已移除原文档中不适用的调用方式。Cloud 结果应记录公开项目 URL、扫描对应提交 SHA、分析范围、Quality Gate 明确条件及问题清单；修复后在相同网站复扫。网站未返回结果前不以历史本机门禁代替。

本次本地工具、服务器数据库、原始日志及加密凭据均位于仓库外 `.workenv/sonar`；服务仅绑定 `127.0.0.1`。扫描使用临时项目令牌，执行结束后已撤销。原始日志含机器路径，因此提交的是去除机器身份信息的结构化证据。SonarQube Cloud 是另一种部署选择；本报告实际结果来自上述本机实例。

官方来源：[发行清单](https://raw.githubusercontent.com/SonarSource/sonar-update-center-properties/master/update-center-source.properties)、[主机要求](https://docs.sonarsource.com/sonarqube-community-build/server-installation/server-host-requirements)、[NPM Scanner 安装说明](https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/scanners/npm/installing)。SonarQube ZIP 和 JDK ZIP 已分别通过官方 SHA-256 校验。
