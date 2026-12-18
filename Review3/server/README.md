# 账号与权限服务原型

这是 Review3 内新增的可运行服务端原型，专门补齐单页原型没有覆盖的认证和治理链路。它使用 Node.js 内置 `http`、`crypto` 和文件 API，不依赖第三方包；账号、申诉、帖子和审计会保存到 `server/data/auth-state.json`，会话令牌只保存在内存中。

## 已实现

- scrypt 密码哈希与常量时间校验；
- HttpOnly、SameSite 会话 Cookie，8 小时过期；
- 密码修改接口，修改后撤销该账号的全部旧会话；
- 登录失败计数，连续 5 次失败锁定 15 分钟；
- `student` / `moderator` / `admin` 角色字段与接口授权；
- 账号状态检查；
- 账号申诉提交；
- moderator 审核申诉；
- 登录、退出、失败、申诉和审核审计记录；
- `/api/auth/me` 用会话读取当前用户，不能由前端角色下拉框替代。
- 帖子创建、帖子编辑和跨账号编辑拒绝；写操作从会话读取作者，不信任请求体中的 `actorId`。
- 举报提交、重复举报拦截、版主举报队列、驳回 / 处理状态和处理后内容隐藏；公开帖子列表不返回已隐藏内容。
- 回复独立举报、回复隐藏、举报目标类型和高风险升级状态；开盒、人肉、隐私泄露及威胁 / 诈骗 / 紧急安全举报进入 high / escalated 状态，处置后写入 resolved / reviewed。
- 服务端回复创建、账号屏蔽 / 解除屏蔽；屏蔽账号的帖子不会出现在当前用户的公开列表中。
- 账号申诉查询和版主审核；服务重启后账号状态、申诉、帖子和审计仍可恢复。
- 账号数据导出和主动注销；导出不包含密码哈希，注销会撤销会话、软删除本人帖子与回复、匿名化举报者并清理屏蔽关系。
- 管理权限分级：moderator 处理内容和查看近期审计，admin 才能导出完整审计；导出动作自身写入审计记录。
- `schema.sql` 提供 PostgreSQL 基线迁移：账号、角色、会话、帖子、回复、举报、治理动作和审计表包含外键、检查约束、举报去重索引和查询索引；部署时由迁移工具执行，不把 JSON 演示状态冒充生产数据库。
- moderator 可通过 `/api/admin/accounts/:id/status` 限制或恢复账号；限制原因随账号状态返回，限制账号保留阅读权限，所有写操作统一拒绝，限制时立即撤销该账号的全部会话。
- 变更请求校验 `Origin`，仅接受本服务的本地来源。
- 发帖、回复和举报在服务端按账号使用独立时间窗口限流，超限返回 429 和 `Retry-After`；浏览器端限制不是唯一防线。

## 启动

```text
node Review3/server/auth-service.cjs
```

默认监听 `http://127.0.0.1:8787`。

服务启动后访问 `http://127.0.0.1:8787/?server=1`，单页前端会先显示登录页，再进入论坛；不带 `server=1` 的本地文件打开方式仍保留纯 localStorage 演示模式。服务端模式会把登录用户绑定到当前会话，不能通过前端账号下拉框改变服务端身份。

状态文件可以通过 `BBS_STATE_FILE` 指定：

```text
BBS_STATE_FILE=D:\\temp\\campus-bbs-auth.json node Review3/server/auth-service.cjs
```

演示账号：

| campusNo | 密码 | 角色 |
|---|---|---|
| `demo-a` | `StudentA!2026` | student |
| `demo-b` | `StudentB!2026` | student |
| `demo-mod` | `Moderator!2026` | student + moderator |

## 测试

```text
node --test Review3/tests/auth-service.test.cjs
```

测试覆盖成功登录、HttpOnly 会话、当前用户读取、失败锁定、密码修改与旧会话撤销、普通账号访问管理接口被拒绝、申诉提交、版主审核和审计记录、跨账号编辑拒绝、账号限制与恢复、限制时会话撤销、异常来源拦截。

## 范围

这是本地服务端原型，已经具备持久化和接口授权；生产部署还需要把状态文件迁移到 PostgreSQL，补充 TLS、密钥轮换、密码重置、校园统一身份认证、设备 / IP 风险控制、申诉材料访问控制、审计留存策略和并发压测。数据库字段与事务边界见 [database-design-final.md](../database-design-final.md)。
