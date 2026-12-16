# SonarQube 静态分析记录

## 当前执行状态

- 记录日期：2026-12-17（Asia/Singapore）
- 结果：**未执行；无 Quality Gate 结果**。
- 本机检查：未发现 `sonar-scanner`、SonarQube 服务监听 `localhost:9000`、Docker/Java 命令或 `SONAR_TOKEN`/`SONAR_HOST_URL` 环境变量。
- 因当前无本地服务及 SonarQube Cloud 项目/令牌，无法认证并上传分析。本报告没有填写虚构问题数或门禁结论。

## 扫描配置

配置：[`sonar-project.properties`](sonar-project.properties)。预期从仓库根目录指定配置文件运行，扫描 `assets/UI原型` 下 HTML 页面，等待 Quality Gate。开始扫描前需启动/提供 SonarQube Community Build 或用户获授权的 Cloud 项目、创建项目 key/token 并将 token 置于环境变量；不要写入仓库。

SonarSource 文档说明 HTML 与 JavaScript/CSS 分析在 Community Build 可用；执行时应检查 scanner 日志实际识别的语言、文件和传感器。该原型把 JavaScript 写在 HTML 的 `<script>` 内联代码中，扫描完成后需确认内联脚本是否进入 JavaScript 分析范围；如果没有，报告必须把内联 JS 的规则覆盖标为缺口，不能以 HTML Quality Gate 代替 JS 静态分析。

- [SonarQube Community Build HTML analysis](https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/languages/html)
- [SonarQube Community Build JavaScript/TypeScript/CSS analysis](https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/languages/javascript-typescript-css)
- [SonarScanner for NPM setup](https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/scanners/npm/installing)
- [SonarQube Cloud scanner setup](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/scanners/sonarscanner-cli)

## 扫描结果填写表（扫描后更新）

| 项目 | 实际值 |
|---|---|
| 扫描日期/时区 | 未执行 |
| SonarQube 版本/类型 | 未提供实例 |
| Scanner 名称/版本 | 未安装/未运行 |
| 分支 / commit | 待执行 |
| 实际分析文件/语言 | 未知；预期 assets/UI原型 下 HTML，inline JS 范围待确认 |
| Quality Gate | 未获取 |
| Bugs | 未获取 |
| Vulnerabilities | 未获取 |
| Security Hotspots（总数/Review 状态） | 未获取 |
| Code Smells | 未获取 |
| Duplications / Lines | 未获取 |
| 修复项及关联提交 | 无（扫描未执行） |
| 复扫日期/结果 | 未执行 |

实际扫描后保存 scanner 控制台输出/服务器结果链接；逐类填写总数、严重度、确认误报/接受风险和修复提交，修复后复扫并记录 Gate。不要在报告中粘贴 token 或其日志。
