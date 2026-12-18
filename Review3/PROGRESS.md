# Review 3 实际进度

> 最后更新：2026-12-18

## 已完成

- 原型：18 条样例、9 版块、使用者 / 管理者双角色、搜索关键词高亮、排序（最新 · 最热）、分页加载更多（每页 20）、刷新（3 秒冷却防刷）、主楼「已编辑」标记、管理者置顶 / 加精 / 删除与恢复、账号禁言 / 恢复、匿名同账号同日共号、投票 / 赞踩 / 积分 / 物品 / 教程 / 直播楼。
- 测试：Node 数据层、可访问性和账号服务测试 58/58；Chromium、Edge、Firefox 当前源码各 69/69，新增回复举报、会话管理、私信通知、密码找回、TOTP MFA 恢复码、校园身份字段映射、危险链接拦截和举报回执测试。
- 质量：本机 SonarQube Community Build 历史扫描 PASS；当前源码的 Semgrep / ESLint / CodeQL 本地扫描均无发现，Cloud 网站待团队接入。
- 材料：45 页最终 PPTX v23、光标标注演示 GIF、README、管理员测试说明、需求追溯、缺陷记录和质量原始结果；PPT 已同步回复举报、私信举报、高风险升级、举报回执、数据导出 / 注销、服务端限流、会话撤销、密码找回、TOTP MFA、管理员审计导出、私信通知、危险链接拦截和 PostgreSQL 迁移说明。
- 演示：新增“演示控制台”入口，提供普通学生 / 举报治理 / 账号治理 / 异常恢复四条可点击旅程、当前状态说明与一键恢复干净本机演示数据；明确 localStorage 仅为原型持久化替代。
- 时间显示：帖子和回复均展示本地化时间，并使用机器可读的 `<time datetime>`；旧种子回复在生成时补齐演示时间。
- 回归：浏览器用例已扩展到 69 项，覆盖演示控制台、时间语义、帖子 / 回复举报、高风险治理、治理/内容/互动/失败审计、审计 JSON 导出和失败结果筛选；Chromium 69/69 通过。
- 质量工具试跑：Semgrep OSS 当前扫描 132 个 Git 跟踪文件 / 168 条规则 / 0 findings；ESLint 为 0 errors / 0 warnings；CodeQL CLI 扫描 7 个 JS/TS 文件与 2 个 Actions 文件 / 201 条规则 / 0 findings。Qodana 需要 Docker，Snyk 需要其 CLI/服务链路；本轮以可本地复跑的三工具组合完成质量与安全检查。原始 JSON/SARIF、汇总报告和截图见 `quality-results/` 与 `screenshots/quality/`。
- 远端：提交 `c9c6cb7` 已推送并与 `origin/review3` 对齐；最近一次代码提交 `61b9b42` 的本地三浏览器回归与静态扫描已通过，`aa5eb64` 对应 Prototype checks 已成功。SonarQube Cloud 仍失败于缺少 `sonar.projectKey` / `sonar.organization`，需团队补充仓库变量后重跑。

## 阻塞

- SonarQube Cloud：缺少组织名 / 项目键 / SONAR_TOKEN，需 Wu-wu-u 团队在 SonarQube Cloud 授权 GitHub 仓库并添加三个仓库 secret。Cloud 工作流 [sonarcloud.yml](../.github/workflows/sonarcloud.yml) 已就绪，接入后自动扫描。
- AI 对话原始导出：需从平台导出，仓库目前只有整理摘要。

## 未验证边界

- 真实手机触摸、多人并发、小时级长稳、PostgreSQL 事务和生产部署级密钥 / 风险控制。

## 下一步

1. 补充 SonarQube Cloud 的组织名 / 项目键 / SONAR_TOKEN（当前 run 已因前两项为空失败）后重跑扫描。
2. 按课程要求导出 AI 原始对话并归档。
3. 若课程材料需要完整证据，继续将三浏览器 68/68 结果和本地质量扫描截图同步到 PPT；代码闭环已完成。

## 账号服务收口（2026-12-18）

- 服务端原型已提供密码哈希、HttpOnly 会话、退出登录、失败 5 次锁定 15 分钟、`/api/auth/me`、角色校验、帖子资源归属校验和账号状态校验。
- 状态文件原子写入并支持重启恢复，保存账号、申诉、帖子和审计记录；会话令牌只保存在内存。
- 版主接口已补齐账号限制 / 恢复：限制账号保留阅读权限，发帖和编辑统一返回拒绝，限制原因通过当前用户接口返回，恢复后重新开放写入。
- 认证生命周期已补齐：过期会话自动清理，密码修改撤销全部旧会话，账号限制立即撤销该账号的现有会话，恢复后重新登录才能继续使用。
- 变更请求增加 Origin 来源校验，拒绝非本服务来源的写请求。
- 服务端测试现为 16 项，合并 Node 数据层和可访问性测试共 47/47；Chromium、Edge、Firefox 浏览器回归仍各 68/68。
- 社交安全：举报分类增加威胁 / 诈骗 / 紧急安全入口；服务端举报记录、重复举报拦截、版主队列、内容隐藏和公开列表过滤已测试；38 个展示媒体完成元数据检查，37 个 PNG 加入不可见 provenance 标记，GIF 保持动画原文件。
- 认证服务说明见 [server/README.md](server/README.md)，数据库边界见 [database-design-final.md](database-design-final.md)。
