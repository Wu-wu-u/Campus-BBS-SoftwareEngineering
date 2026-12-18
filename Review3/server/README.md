# 账号与权限服务原型

这是 Review3 内新增的可运行服务端原型，专门补齐单页原型没有覆盖的认证和治理链路。它使用 Node.js 内置 `http` 与 `crypto`，不依赖第三方包，数据保存在进程内存中，服务重启后重置为演示数据。

## 已实现

- scrypt 密码哈希与常量时间校验；
- HttpOnly、SameSite 会话 Cookie，8 小时过期；
- 登录失败计数，连续 5 次失败锁定 15 分钟；
- `student` / `moderator` / `admin` 角色字段与接口授权；
- 账号状态检查；
- 账号申诉提交；
- moderator 审核申诉；
- 登录、退出、失败、申诉和审核审计记录；
- `/api/auth/me` 用会话读取当前用户，不能由前端角色下拉框替代。

## 启动

```text
node Review3/server/auth-service.cjs
```

默认监听 `http://127.0.0.1:8787`。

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

测试覆盖成功登录、HttpOnly 会话、当前用户读取、失败锁定、普通账号访问管理接口被拒绝、申诉提交、版主审核和审计记录。

## 范围

这是本地服务端原型，不是生产认证系统。生产部署仍需 PostgreSQL 持久化、TLS、密钥轮换、CSRF 防护、密码重置、校园统一身份认证、设备 / IP 风险控制、申诉材料访问控制、审计留存策略和并发压测。数据库字段与事务边界见 [database-design-final.md](../database-design-final.md)。
