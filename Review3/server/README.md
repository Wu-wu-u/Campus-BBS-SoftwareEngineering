# 账号与权限服务原型

这是 Review3 内新增的可运行服务端原型，专门补齐单页原型没有覆盖的认证和治理链路。它使用 Node.js 内置 `http`、`crypto` 和文件 API，不依赖第三方包；账号、申诉、帖子和审计会保存到 `server/data/auth-state.json`，会话令牌只保存在内存中。

## 已实现

- scrypt 密码哈希与常量时间校验；
- 演示校园身份注册：校验校园编号、姓名、学院和身份类型后创建账号名与密码；
- 账号名 + 密码登录；旧 demo campusNo 登录方式保留用于兼容已有演示脚本；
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
- 用户可以查看当前账号的活动会话并一键撤销全部会话；密码修改、账号限制和注销也会撤销会话。
- 密码找回使用一次性 15 分钟令牌，服务端只保存令牌哈希，重置成功后撤销全部会话；请求对未知账号返回相同结果，避免账号枚举。演示环境返回 `demoToken`，生产环境必须由已验证邮箱或校园身份渠道发送。
- 用户可以 enrollment TOTP MFA；验证成功后旧会话撤销，后续登录必须提供当前 6 位验证码或一次性恢复码。恢复码只在启用时明文返回一次，服务端只保存哈希，使用后立即失效；生产环境应加密保存 MFA 秘钥并提供人工审核的恢复流程。
- 私信与通知提供纯文本消息、双向屏蔽检查、账号级每小时 20 条限流、长度校验、收件通知和已读标记；当前不接受附件，生产环境仍需链接 / 文件安全扫描和人工举报入口。
- 举报提交会通知所有在线版主，高风险举报标记为优先处理；版主处理后向举报人发送处理结果通知，形成“提交 - 审核 - 回执”闭环。
- 密码找回请求按来源地址和账号限流，未知账号与已知账号仍返回相同 202 响应，降低枚举和滥用风险。
- 密码找回支持使用校园编号、姓名、学院和身份类型核验身份，不要求输入账号名；演示身份目录见 `campus-sso-mapping.example.json` 对应的虚构身份样例。
- 举报提交时保存内容 SHA-256、最多 200 字摘录和采集时间；版主可以核对编辑 / 删除前的证据指纹，生产环境应把原文版本和附件哈希放入受控证据存储。
- 私信也可以独立举报；版主处理后消息隐藏，双方后续读取不再返回该消息，举报同样保留高风险升级和证据指纹。
- 服务端拒绝帖子、回复和私信中的 `javascript:`、`vbscript:` 以及 HTML / JavaScript `data:` 链接；普通 HTTPS 外链仍需生产环境安全信誉、恶意重定向和钓鱼检测。
- `schema.sql` 提供 PostgreSQL 基线迁移：账号、角色、会话、帖子、回复、举报、治理动作和审计表包含外键、检查约束、举报去重索引和查询索引；部署时由迁移工具执行，不把 JSON 演示状态冒充生产数据库。
- `postgresql-demo-seed.sql` 提供幂等虚构种子：角色、校园身份目录、账号名密码、角色绑定和版块目录；只用于演示数据库初始化。
- moderator 可通过 `/api/admin/accounts/:id/status` 限制或恢复账号；限制原因随账号状态返回，限制账号保留阅读权限，所有写操作统一拒绝，限制时立即撤销该账号的全部会话。
- 变更请求校验 `Origin`，仅接受本服务的本地来源。
- 发帖、回复和举报在服务端按账号使用独立时间窗口限流，超限返回 429 和 `Retry-After`；浏览器端限制不是唯一防线。
- PostgreSQL 登录失败按账号原子计数，连续 5 次失败锁定 15 分钟；成功登录会清零失败计数。字段和约束见 `migrations/003_login_lockout.sql`。

## 权限协议与治理约定

服务端从会话和数据库角色读取权限，前端页面只负责展示入口。每个写请求先校验来源、会话、账号状态、资源归属和角色，再执行事务并写入审计事件。

| 角色 | 可执行操作 | 禁止操作 |
|---|---|---|
| `student` | 浏览、搜索、发帖、回复、编辑本人内容、收藏、投票、赞踩、举报、私信、屏蔽、查看本人通知/会话、提交申诉、导出和注销本人数据 | 处理举报、隐藏内容、限制账号、查看管理审计 |
| `moderator` | 继承 `student`；读取举报队列、处理帖子/回复/私信举报、隐藏/恢复内容、限制/恢复账号、审核申诉、查看近期审计 | 导出完整审计、修改角色来源、直接读取密码或会话令牌 |
| `admin` | 继承 `moderator`；导出完整审计、执行管理初始化和环境级配置 | 读取密码哈希明文、绕过审计写入 |

账号角色由已验证校园身份的 `groups` 声明映射：`bbs-admin → admin`，`bbs-moderator → moderator`，其他有效身份 → `student`。请求体中的 `role`、`actorId` 和 `userId` 不参与授权。账号限制保留阅读权限，拒绝发帖、回复、举报、私信、投票、赞踩和积分互动，并立即撤销全部活动会话。

### HTTP 接口协议

所有 JSON 请求使用 `Content-Type: application/json`。变更请求必须携带同源 `Origin` 和 HttpOnly `bbs_session` Cookie。成功响应返回资源或 `{ ok: true }`；失败响应统一返回 `{ error: string }`，状态码使用 `400` 参数错误、`401` 未登录、`403` 权限/账号状态拒绝、`404` 资源不存在、`409` 重复操作、`429` 频率超限。

| 方法 | 路径 | 认证 / 权限 | 作用 |
|---|---|---|---|
| GET | `/api/health` | 无 | 健康检查 |
| POST | `/api/auth/register` | 无 | 校园身份核验后创建账号 |
| POST | `/api/auth/login` | 无 | 账号名密码登录，失败计数和锁定 |
| POST | `/api/auth/logout` | 会话 | 撤销当前账号会话 |
| GET | `/api/auth/me` | 会话 | 返回当前会话绑定的用户和角色 |
| POST | `/api/auth/password-reset/request` | 无 | 按校园身份发起找回，统一响应防枚举 |
| POST | `/api/auth/password-reset/confirm` | 找回令牌 | 一次性令牌重置密码并撤销会话 |
| POST | `/api/auth/password` | 会话 | 修改密码并撤销旧会话 |
| GET/POST | `/api/content/posts` | GET 无；POST 会话 | 查询可见帖子 / 创建帖子 |
| POST | `/api/content/posts/:id/replies` | 会话 | 创建回复，校验作者、账号状态和频率 |
| POST | `/api/content/posts/:id/reports` | 会话 | 举报帖子，按举报者和目标去重 |
| POST | `/api/content/posts/:postId/replies/:replyId/reports` | 会话 | 举报回复，支持高风险升级 |
| GET | `/api/admin/reports` | moderator/admin | 查看待处理举报 |
| POST | `/api/admin/reports/:id` | moderator/admin | 驳回、隐藏或恢复举报目标 |
| POST | `/api/admin/accounts/:id/status` | moderator/admin | 限制或恢复账号，原因必填 |
| POST/GET | `/api/account/appeals` | 会话 | 提交或查看本人申诉 |
| POST | `/api/admin/appeals/:id` | moderator/admin | 审核申诉并记录决定 |
| GET | `/api/admin/audit` | moderator/admin | 查看近期审计事件 |
| GET | `/api/admin/audit/export` | admin | 导出完整审计并记录导出动作 |
| GET/DELETE | `/api/account` | 会话 | 导出本人数据 / 确认注销账号 |
| GET/POST | `/api/account/sessions` | 会话 | 查看会话 / 撤销其他会话 |
| POST | `/api/account/messages/:id/reports` | 会话 | 举报私信并进入治理队列 |

审计事件至少记录 `actorId`、`action`、`targetType`、`targetId`、`result`、`reason`、`createdAt` 和 `requestId`。治理操作先写业务状态，再写审计；失败时事务回滚。演示配置保留全部审计，管理员可以按部署要求设置归档周期、访问范围和备份策略。

### 管理员初始化协议

初始化顺序固定为：执行 schema → 执行迁移 → 导入虚构种子 → 绑定已验证校园身份组 → 使用管理员账号登录 → 检查 `/api/auth/me` → 执行一次审计查询和导出。管理员首次登录后应立即更换演示密码，并将角色组、审计留存周期、备份位置和告警接收人写入部署配置。所有初始化和角色变更必须保留审计记录。

## 校园身份字段映射样例

`campus-sso-mapping.example.json` 提供了一套可演示的 OIDC 字段映射。样例把身份系统声明映射为服务端用户字段：

| 身份声明 | 服务端字段 | 用途 |
|---|---|---|
| `sub` | `externalSubject` | 身份系统中的稳定用户标识 |
| `campus_id` | `campusNo` | 学号或工号 |
| `name` | `displayName` | 展示名 |
| `email` | `email` | 已验证联系地址 |
| `org_unit` | `department` | 学院、部门或组织单元 |
| `identity_type` | `identityType` | undergraduate / graduate / faculty / staff |
| `account_status` | `accountStatus` | active / enrolled / employed |
| `groups` | `groups` | moderator / admin 组映射 |

演示角色规则为：`bbs-admin` 映射 `admin`，`bbs-moderator` 映射 `moderator`，其余有效校园身份映射 `student`。只有服务端验证过的 OIDC 声明才能触发角色映射；前端不能提交角色字段覆盖映射结果。文件中的 issuer、地址、claim 和 group 名称都是虚构值，接入真实学校系统时替换为学校提供的配置。

演示注册请求调用 `POST /api/auth/register`，提交 `campusNo`、`name`、`department`、`identityType`、`username` 和 `password`。注册成功后登录请求使用 `username` 和 `password`；找回密码请求调用 `POST /api/auth/password-reset/request`，只提交校园身份字段。

## 启动

```text
node Review3/server/auth-service.cjs
```

## PostgreSQL 演示初始化

在已安装 PostgreSQL 的环境中执行：

```text
createdb campus_bbs_review3
psql -d campus_bbs_review3 -f Review3/server/schema.sql
psql -d campus_bbs_review3 -f Review3/server/postgresql-demo-seed.sql
```

没有本机 PostgreSQL 时，可以在安装 Docker Desktop 的开发机上直接启动同一套演示数据库：

```text
docker compose -f Review3/server/docker-compose.postgres.yml up -d
$env:DATABASE_URL = "postgres://review3:review3_demo_password@127.0.0.1:5432/campus_bbs_review3"
npm install
npm run db:check
node Review3/server/postgres-auth-service.cjs
```

初始化脚本只在数据卷第一次创建时执行；要重建虚构演示数据，先停止容器并删除 `review3-postgres-data` 数据卷，再重新启动。该数据卷只包含虚构账号和帖子。

已有旧版 Review3 数据库时，先执行 `server/migrations/002_identity_accounts.sql`，再执行种子文件；全新数据库直接执行 `schema.sql` 和种子文件。

已有 PostgreSQL 数据库还需要执行 `server/migrations/003_login_lockout.sql`，再启动服务。

数据库可用时执行连接验收：

```text
npm install
$env:DATABASE_URL = "postgres://用户名:密码@127.0.0.1:5432/campus_bbs_review3"
npm run db:check
```

`postgres-check.cjs` 会实际连接数据库、检查关键表和 4 个演示账号；没有 `DATABASE_URL`、`pg` 包或数据库服务时返回失败，不把静态 SQL 校验当成数据库运行结果。

`postgres-repository.cjs` 已把账号、帖子、回复、举报、通知、私信、屏蔽、申诉和审计访问拆成独立 repository；注册使用身份核验 + 创建账号 + 密码凭据 + student 角色的单事务。`postgres-auth-service.cjs` 通过 `pg.Pool` 直接调用该 repository，JSON 服务仍作为无数据库的本地兼容模式保留。

`postgres-auth-service.cjs` 提供 PostgreSQL 入口的可运行切片，覆盖注册、账号名密码登录、HttpOnly 会话、当前用户、退出、帖子列表、发帖、回复、帖子举报、版主举报队列、举报处理、私信、通知已读、屏蔽、账号限制、账号申诉、审计查询、数据导出和账号注销：

```text
$env:DATABASE_URL = "postgres://用户名:密码@127.0.0.1:5432/campus_bbs_review3"
node Review3/server/postgres-auth-service.cjs
```

它监听 `127.0.0.1:8788`，与现有 JSON 原型服务的 `8787` 端口并存；打开 `http://127.0.0.1:8788/?server=1` 可以直接进入带 PostgreSQL 认证的原型页面。

内容治理 repository 还覆盖帖子、回复、举报去重、证据保存和版主处理事务；帖子、回复或私信被处理时写入隐藏状态，并同步写入 `moderation_actions`。

PostgreSQL 入口已经覆盖账号名登录、校园身份目录、角色、版块、内容、治理和社交数据；`schema.sql` 与 `postgresql-demo-seed.sql` 用于初始化演示数据库。JSON 服务只保留为独立的 localStorage / 文件持久化演示模式，不与 PostgreSQL 结果混用。

默认监听 `http://127.0.0.1:8787`。

服务启动后访问 `http://127.0.0.1:8787/?server=1`，单页前端会先显示登录页，再进入论坛；不带 `server=1` 的本地文件打开方式仍保留纯 localStorage 演示模式。服务端模式会把登录用户绑定到当前会话，不能通过前端账号下拉框改变服务端身份。

状态文件可以通过 `BBS_STATE_FILE` 指定：

```text
BBS_STATE_FILE=D:\\temp\\campus-bbs-auth.json node Review3/server/auth-service.cjs
```

兼容演示账号：

| 登录账号名 | 密码 | 角色 |
|---|---|---|
| `student_a` | `StudentA!2026` | student |
| `student_b` | `StudentB!2026` | student |
| `moderator_demo` | `Moderator!2026` | student + moderator |
| `admin_demo` | `Admin!2026` | student + admin |

注册演示身份：

| campusNo | 姓名 | 学院 | identityType |
|---|---|---|---|
| `20260001` | `林同学` | `计算机学院` | `undergraduate` |
| `20260002` | `周同学` | `人文学院` | `undergraduate` |
| `20260003` | `陈老师` | `计算机学院` | `faculty` |

## 测试

```text
node --test Review3/tests/auth-service.test.cjs
```

测试覆盖成功登录、HttpOnly 会话、当前用户读取、失败锁定、密码修改与旧会话撤销、普通账号访问管理接口被拒绝、申诉提交、版主审核和审计记录、跨账号编辑拒绝、账号限制与恢复、限制时会话撤销、异常来源拦截。

## 范围

这是本地服务端原型，已经具备持久化和接口授权；生产部署还需要把状态文件迁移到 PostgreSQL，补充 TLS、密钥轮换、密码重置、校园统一身份认证、设备 / IP 风险控制、申诉材料访问控制、审计留存策略和并发压测。数据库字段与事务边界见 [database-design-final.md](../database-design-final.md)。
