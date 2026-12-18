# 校园 BBS 最终数据库设计

这份设计对应 Review3 已实现的功能和最终 PPT。浏览器原型仍使用 localStorage；下面的表、约束和事务说明是服务端落地时的完整数据边界，不把它写成已经运行的 PostgreSQL 服务。

## 1. 账户、登录和角色

| 表 | 关键字段 | 约束和用途 |
|---|---|---|
| `users` | `id`, `campus_no`, `display_name`, `status`, `created_at` | `campus_no` 唯一；`status` 为 `active` / `muted` / `locked`；保存学生账号基本状态，不保存明文密码。 |
| `password_credentials` | `user_id`, `password_hash`, `algorithm`, `changed_at` | 一对一；只保存成熟密码哈希和算法参数，禁止保存密码原文。 |
| `roles` | `id`, `name` | `student`、`moderator`、`admin` 分开定义。 |
| `user_roles` | `user_id`, `role_id`, `granted_at`, `granted_by` | `(user_id, role_id)` 唯一；管理角色由授权记录产生，不能由前端下拉框决定。 |
| `sessions` | `id`, `user_id`, `token_digest`, `expires_at`, `revoked_at` | 只保存会话令牌摘要；退出登录、超时和管理员撤销均可使会话失效。 |
| `login_events` | `id`, `user_id`, `success`, `reason`, `ip_hash`, `created_at` | 记录成功、失败、退出和异常登录；原始 IP 按安全策略保护。 |

正式登录流程是：提交校园账号和密码 → 服务端校验哈希与账号状态 → 创建会话 → 按会话读取角色 → 每个写操作再次检查账号状态和资源权限。当前服务端原型已实现这条链路；“同学 A / 同学 B”和“管理者账号”是可重复演示身份。

## 2. 内容和互动

| 表 | 关键约束 |
|---|---|
| `boards` | `slug` 唯一；保存版块、排序、可见状态和分类提示。 |
| `posts` | `author_id`、`board_id`、`title`、`body`、`visibility`、`deleted_at`；软删除，不从审计和积分来源中消失。 |
| `replies` | `post_id`、`author_id`、`parent_reply_id`、`body`；父回复必须属于同一帖子，支持楼中楼。 |
| `anonymous_daily_ids` | `(user_id, campus_day)` 唯一；公开层只返回匿名编号，内部映射受权限保护。 |
| `favorites` | `(user_id, post_id)` 唯一；取消收藏删除或失效该行。 |
| `post_reactions` | `(user_id, post_id)` 唯一；`value` 只能是 `up` / `down`，再次点击相同值取消，切换值更新。 |
| `polls`, `poll_options`, `poll_votes` | `poll_votes` 以 `(poll_id, user_id)` 唯一；截止前允许更新选项，截止后拒绝写入。 |
| `direct_messages` / `notifications` | 私信只保存纯文本；收件通知可读 / 已读，发送前检查双向屏蔽关系并按账号限流。 |

## 3. 举报、账号治理和审计

| 表 | 关键字段 | 说明 |
|---|---|---|
| `reports` | `id`, `reporter_id`, `target_type`, `target_id`, `reason`, `status`, `created_at` | `status` 为 `pending` / `rejected` / `hidden` / `restored`；重复举报按 `(reporter_id, target_type, target_id, active_window)` 控制。 |
| `moderation_actions` | `id`, `moderator_id`, `target_type`, `target_id`, `action`, `reason`, `request_key` | 每个处理动作留原因和幂等键，隐藏 / 恢复必须能回溯到对应举报。 |
| `account_restrictions` | `user_id`, `kind`, `reason`, `starts_at`, `ends_at`, `lifted_at`, `operator_id` | 限制账号保留阅读权限，写操作统一由服务端策略拒绝。 |
| `audit_events` | `actor_id`, `action`, `target_type`, `target_id`, `result`, `request_key`, `created_at` | 追加写入；成功、失败、待确认都保留，旧记录不可由业务接口修改。 |

隐藏内容和举报状态必须在同一事务内更新；任一写入失败就回滚，并记录失败审计。恢复内容后，前台可见性、内容管理和举报列表从同一提交结果读取。

## 4. 积分分账

| 表 | 用途 |
|---|---|
| `contribution_wallets` / `contribution_entries` | 记录发帖、回复等可冲销贡献分；软删除时按原奖励事件冲销一次。 |
| `thanks_wallets` / `thanks_entries` | 记录向公开作者赠送的感谢积分，不与匿名内容建立公开关联。 |
| `point_events` | 保存来源内容、规则版本、审批人、幂等键和最终结果。 |
| `goals` / `goal_supports` | 公益目标和账号支持记录；同一账号对同一目标的每次支持都有事件和流水。 |

贡献分和感谢积分不共用余额。赠送操作按发送者与接收者 ID 的固定顺序加锁，检查余额、冻结状态、每日次数和请求键，写入两侧流水后再提交。

## 5. 事务、索引和恢复

- 榜单候选使用 `posts(board_id, published_at, id)` 的组合索引，回复统计使用 `replies(post_id, deleted_at)`；在同一查询快照中完成候选、计数、排序和 3/4/3 配额合并。
- 所有写接口接受 `request_key`；相同请求键和相同摘要返回原回执，不重复扣分、投票或处理举报；摘要不同返回冲突。
- 发帖 / 回复事务包含内容、贡献分和回执；举报治理事务包含状态变更和审计；积分赠送事务包含双方钱包和两条反向流水。
- 数据恢复演练包括空库建表、备份恢复、迁移回滚、余额核账、孤儿外键检查和审计连续性检查。
- 当前运行数据使用原子替换写入 JSON 状态文件，服务端测试覆盖 HTTP 会话、权限和重启恢复；可执行 PostgreSQL 基线迁移见 [`server/schema.sql`](server/schema.sql)，包含外键、检查约束、举报去重索引和查询索引。真正部署仍需迁移工具、事务实现、并发测试、备份恢复演练和连接池配置。
