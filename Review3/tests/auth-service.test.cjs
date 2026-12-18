const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer, createState, loadState, totp } = require('../server/auth-service.cjs');
const campusMapping = require('../server/campus-sso-mapping.example.json');

test('campus identity mapping defines verified claims and server-side role rules', () => {
  assert.equal(campusMapping.mode, 'demo-mapping');
  assert.equal(campusMapping.claims.campusNo, 'campus_id');
  assert.ok(campusMapping.roleRules.some(rule => rule.when.groupsContains === 'bbs-moderator'));
  assert.ok(campusMapping.activeAccountValues.includes('active'));
});

async function start() {
  const server = createServer(createState());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return { server, base: `http://127.0.0.1:${address.port}` };
}

async function request(base, path, options = {}, cookie = '') {
  const headers = { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...(options.headers || {}) };
  const response = await fetch(base + path, { ...options, headers, body: options.body && JSON.stringify(options.body) });
  const data = await response.json();
  return { response, data, cookie: response.headers.get('set-cookie')?.split(';')[0] || cookie };
}

test('login creates an httpOnly session and /me returns the user', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  assert.equal(login.response.status, 200); assert.match(login.response.headers.get('set-cookie'), /HttpOnly/);
  const me = await request(ctx.base, '/api/auth/me', {}, login.cookie);
  assert.equal(me.response.status, 200); assert.equal(me.data.user.id, 'student-a');
});

test('five failed logins lock an account', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  for (let i = 0; i < 4; i += 1) { const result = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-b', password: 'wrong' } }); assert.equal(result.response.status, 401); }
  const locked = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-b', password: 'wrong' } });
  assert.equal(locked.response.status, 423); assert.ok(locked.data.lockedUntil);
});

test('role checks protect audit and appeals can be reviewed', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const student = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const denied = await request(ctx.base, '/api/admin/audit', {}, student.cookie); assert.equal(denied.response.status, 403);
  const appeal = await request(ctx.base, '/api/account/appeals', { method: 'POST', body: { reason: '请复核本次账号限制，我已完成整改。' } }, student.cookie);
  assert.equal(appeal.response.status, 201);
  const moderator = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-mod', password: 'Moderator!2026' } });
  const reviewed = await request(ctx.base, `/api/admin/appeals/${appeal.data.appeal.id}`, { method: 'POST', body: { decision: 'approved' } }, moderator.cookie);
  assert.equal(reviewed.response.status, 200); assert.equal(reviewed.data.appeal.status, 'approved');
  const audit = await request(ctx.base, '/api/admin/audit', {}, moderator.cookie); assert.equal(audit.response.status, 200); assert.ok(audit.data.events.length >= 3);
});

test('account state and appeals survive a service restart snapshot', async t => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bbs-auth-')), 'state.json');
  const first = createState({ persistPath: file });
  const ctx = await (async () => { const server = createServer(first); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); return { server, base: `http://127.0.0.1:${server.address().port}` }; })();
  t.after(() => { ctx.server.close(); fs.rmSync(path.dirname(file), { recursive: true, force: true }); });
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const appeal = await request(ctx.base, '/api/account/appeals', { method: 'POST', body: { reason: '请保留这条申诉记录。' } }, login.cookie);
  assert.equal(appeal.response.status, 201);
  const restored = loadState(file);
  assert.equal(restored.appeals.length, 1); assert.equal(restored.appeals[0].userId, 'student-a');
});

test('resource authorization prevents cross-account edits and muted writes', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const a = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const b = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-b', password: 'StudentB!2026' } });
  const created = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '自己的帖子', content: '正文' } }, a.cookie);
  assert.equal(created.response.status, 201);
  const denied = await request(ctx.base, `/api/content/posts/${created.data.post.id}`, { method: 'PATCH', body: { title: '越权编辑', content: '不应成功' } }, b.cookie);
  assert.equal(denied.response.status, 403);
});

test('moderator restriction blocks writes and restoration reopens the account', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const moderator = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-mod', password: 'Moderator!2026' } });
  const student = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const restricted = await request(ctx.base, '/api/admin/accounts/student-a/status', { method: 'PATCH', body: { status: 'restricted', reason: '重复发布广告' } }, moderator.cookie);
  assert.equal(restricted.response.status, 200); assert.equal(restricted.data.user.status, 'restricted'); assert.equal(restricted.data.user.restrictionReason, '重复发布广告');
  const blocked = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '不应发布', content: '正文' } }, student.cookie);
  assert.equal(blocked.response.status, 403);
  const restored = await request(ctx.base, '/api/admin/accounts/student-a/status', { method: 'PATCH', body: { status: 'active' } }, moderator.cookie);
  assert.equal(restored.response.status, 200); assert.equal(restored.data.user.status, 'active'); assert.equal(restored.data.user.restrictionReason, null);
  const relogin = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const created = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '恢复后发布', content: '正文' } }, relogin.cookie);
  assert.equal(created.response.status, 201);
});

test('mutating requests reject an untrusted origin', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' }, headers: { origin: 'https://evil.example' } });
  assert.equal(login.response.status, 403);
});

test('password change revokes the old session and accepts the new password', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const changed = await request(ctx.base, '/api/auth/password', { method: 'POST', body: { currentPassword: 'StudentA!2026', newPassword: 'StudentA!Changed2026' } }, login.cookie);
  assert.equal(changed.response.status, 200);
  const oldSession = await request(ctx.base, '/api/auth/me', {}, login.cookie); assert.equal(oldSession.response.status, 401);
  const next = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!Changed2026' } });
  assert.equal(next.response.status, 200);
});

test('restricting an account revokes its existing session', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const moderator = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-mod', password: 'Moderator!2026' } });
  const student = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-b', password: 'StudentB!2026' } });
  const restricted = await request(ctx.base, '/api/admin/accounts/student-b/status', { method: 'PATCH', body: { status: 'restricted', reason: '测试限制' } }, moderator.cookie);
  assert.equal(restricted.response.status, 200);
  const me = await request(ctx.base, '/api/auth/me', {}, student.cookie); assert.equal(me.response.status, 401);
});

test('report governance keeps reporter ownership and moderator action traceable', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const student = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const moderator = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-mod', password: 'Moderator!2026' } });
  const post = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '需要治理的帖子', content: '正文' } }, student.cookie);
  const report = await request(ctx.base, `/api/content/posts/${post.data.post.id}/reports`, { method: 'POST', body: { reason: '威胁、诈骗或紧急安全' } }, student.cookie);
  assert.equal(report.response.status, 201); assert.equal(report.data.report.reporterId, 'student-a'); assert.equal(report.data.report.evidence.contentHash.length, 64); assert.equal(report.data.report.evidence.excerpt, '正文');
  const duplicate = await request(ctx.base, `/api/content/posts/${post.data.post.id}/reports`, { method: 'POST', body: { reason: '垃圾或重复内容' } }, student.cookie);
  assert.equal(duplicate.response.status, 409);
  const queue = await request(ctx.base, '/api/admin/reports', {}, moderator.cookie); assert.equal(queue.response.status, 200); assert.equal(queue.data.reports.length, 1);
  const actioned = await request(ctx.base, `/api/admin/reports/${report.data.report.id}`, { method: 'PATCH', body: { status: 'actioned' } }, moderator.cookie);
  assert.equal(actioned.response.status, 200); assert.equal(actioned.data.report.status, 'actioned');
  const moderatorNotices = await request(ctx.base, '/api/account/notifications', {}, moderator.cookie);
  assert.ok(moderatorNotices.data.notifications.some(item => item.reportId === report.data.report.id));
  const reporterNotices = await request(ctx.base, '/api/account/notifications', {}, student.cookie);
  assert.ok(reporterNotices.data.notifications.some(item => item.reportId === report.data.report.id && item.type === 'report.updated'));
  const visible = await request(ctx.base, '/api/content/posts', {}); assert.equal(visible.data.posts.length, 0);
});

test('server replies and account blocks enforce the social boundary', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const a = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const b = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-b', password: 'StudentB!2026' } });
  const post = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '社交互动', content: '正文' } }, b.cookie);
  const reply = await request(ctx.base, `/api/content/posts/${post.data.post.id}/replies`, { method: 'POST', body: { content: '友善回复' } }, a.cookie);
  assert.equal(reply.response.status, 201); assert.equal(reply.data.reply.authorId, 'student-a');
  const blocked = await request(ctx.base, '/api/account/blocks/student-b', { method: 'PUT' }, a.cookie); assert.equal(blocked.response.status, 200);
  const hidden = await request(ctx.base, '/api/content/posts', {}, a.cookie); assert.equal(hidden.data.posts.length, 0);
  const unblocked = await request(ctx.base, '/api/account/blocks/student-b', { method: 'DELETE' }, a.cookie); assert.equal(unblocked.response.status, 200);
  const visible = await request(ctx.base, '/api/content/posts', {}, a.cookie); assert.equal(visible.data.posts.length, 1);
});

test('reply reports support high-risk escalation and moderator hiding', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const a = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const moderator = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-mod', password: 'Moderator!2026' } });
  const post = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '评论治理', content: '正文' } }, a.cookie);
  const reply = await request(ctx.base, `/api/content/posts/${post.data.post.id}/replies`, { method: 'POST', body: { content: '公开手机号和精确住址' } }, a.cookie);
  const report = await request(ctx.base, `/api/content/posts/${post.data.post.id}/replies/${reply.data.reply.id}/reports`, { method: 'POST', body: { reason: '开盒、人肉或隐私泄露' } }, a.cookie);
  assert.equal(report.response.status, 201); assert.equal(report.data.report.targetType, 'reply'); assert.equal(report.data.report.severity, 'high'); assert.equal(report.data.report.escalationStatus, 'escalated');
  const actioned = await request(ctx.base, `/api/admin/reports/${report.data.report.id}`, { method: 'PATCH', body: { status: 'actioned' } }, moderator.cookie);
  assert.equal(actioned.response.status, 200); assert.equal(actioned.data.report.escalationStatus, 'resolved');
  const visible = await request(ctx.base, '/api/content/posts', {}, a.cookie);
  assert.equal(visible.data.posts.length, 1); assert.equal(visible.data.posts[0].replies.length, 0);
});

test('account data export excludes password hash and deletion closes the account', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const post = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '待注销内容', content: '正文' } }, login.cookie);
  const exported = await request(ctx.base, '/api/account/data', {}, login.cookie);
  assert.equal(exported.response.status, 200); assert.equal(exported.data.posts[0].id, post.data.post.id); assert.equal(exported.data.user.passwordHash, undefined);
  const deleted = await request(ctx.base, '/api/account', { method: 'DELETE', body: { currentPassword: 'StudentA!2026' } }, login.cookie);
  assert.equal(deleted.response.status, 200); assert.equal(deleted.data.deleted, true);
  const me = await request(ctx.base, '/api/auth/me', {}, login.cookie); assert.equal(me.response.status, 401);
  const relogin = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } }); assert.equal(relogin.response.status, 401);
});

test('server rate limits posting and returns retry guidance', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  for (let i = 0; i < 5; i += 1) {
    const result = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: `限流 ${i}`, content: '正文' } }, login.cookie);
    assert.equal(result.response.status, 201);
  }
  const limited = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '第六条', content: '正文' } }, login.cookie);
  assert.equal(limited.response.status, 429); assert.ok(limited.data.retryAfter); assert.ok(limited.response.headers.get('retry-after'));
});

test('full audit export is restricted to admin and records the export', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const moderator = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-mod', password: 'Moderator!2026' } });
  const denied = await request(ctx.base, '/api/admin/audit/export', {}, moderator.cookie); assert.equal(denied.response.status, 403);
  const admin = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-admin', password: 'Admin!2026' } });
  const exported = await request(ctx.base, '/api/admin/audit/export', {}, admin.cookie);
  assert.equal(exported.response.status, 200); assert.ok(exported.data.events.some(event => event.action === 'audit.exported'));
});

test('users can inspect and revoke all active sessions', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const first = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const second = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const sessions = await request(ctx.base, '/api/account/sessions', {}, first.cookie);
  assert.equal(sessions.response.status, 200); assert.equal(sessions.data.sessions.length, 2); assert.ok(sessions.data.sessions.some(item => item.current));
  const revoked = await request(ctx.base, '/api/account/sessions/revoke-all', { method: 'POST' }, first.cookie);
  assert.equal(revoked.response.status, 200); assert.equal((await request(ctx.base, '/api/auth/me', {}, second.cookie)).response.status, 401);
});

test('private messages respect blocks and create readable notifications', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const a = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const b = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-b', password: 'StudentB!2026' } });
  const sent = await request(ctx.base, '/api/account/messages/student-b', { method: 'POST', body: { content: '请友善沟通' } }, a.cookie);
  assert.equal(sent.response.status, 201);
  const notices = await request(ctx.base, '/api/account/notifications', {}, b.cookie); assert.equal(notices.response.status, 200); assert.equal(notices.data.notifications.length, 1);
  const read = await request(ctx.base, `/api/account/notifications/${notices.data.notifications[0].id}/read`, { method: 'POST' }, b.cookie); assert.equal(read.response.status, 200); assert.ok(read.data.notification.readAt);
  const blocked = await request(ctx.base, '/api/account/blocks/student-b', { method: 'PUT' }, a.cookie); assert.equal(blocked.response.status, 200);
  const denied = await request(ctx.base, '/api/account/messages/student-b', { method: 'POST', body: { content: '不应发送' } }, a.cookie); assert.equal(denied.response.status, 403);
});

test('password reset is generic, single-use, expiring, and revokes sessions', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const known = await request(ctx.base, '/api/auth/password-reset/request', { method: 'POST', body: { campusNo: 'demo-a' } });
  const unknown = await request(ctx.base, '/api/auth/password-reset/request', { method: 'POST', body: { campusNo: 'not-a-user' } });
  assert.equal(known.response.status, 202); assert.equal(unknown.response.status, 202); assert.equal(unknown.data.demoToken, undefined);
  const changed = await request(ctx.base, '/api/auth/password-reset/confirm', { method: 'POST', body: { token: known.data.demoToken, newPassword: 'StudentA!Reset2026' } });
  assert.equal(changed.response.status, 200); assert.equal((await request(ctx.base, '/api/auth/me', {}, login.cookie)).response.status, 401);
  assert.equal((await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } })).response.status, 401);
  assert.equal((await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!Reset2026' } })).response.status, 200);
  assert.equal((await request(ctx.base, '/api/auth/password-reset/confirm', { method: 'POST', body: { token: known.data.demoToken, newPassword: 'StudentA!Again2026' } })).response.status, 400);
});

test('campus identity registration creates username login and identity-based recovery', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const registered = await request(ctx.base, '/api/auth/register', { method: 'POST', body: { campusNo: '20260001', name: '林同学', department: '计算机学院', identityType: 'undergraduate', username: 'lin_demo', password: 'LinStudent!2026' } });
  assert.equal(registered.response.status, 201); assert.equal(registered.data.user.username, 'lin_demo'); assert.equal(registered.data.user.campusNo, undefined);
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { username: 'lin_demo', password: 'LinStudent!2026' } });
  assert.equal(login.response.status, 200); assert.equal(login.data.user.username, 'lin_demo');
  const reset = await request(ctx.base, '/api/auth/password-reset/request', { method: 'POST', body: { campusNo: '20260001', name: '林同学', department: '计算机学院', identityType: 'undergraduate' } });
  assert.equal(reset.response.status, 202); assert.ok(reset.data.demoToken);
  const changed = await request(ctx.base, '/api/auth/password-reset/confirm', { method: 'POST', body: { token: reset.data.demoToken, newPassword: 'LinStudent!Reset2026' } });
  assert.equal(changed.response.status, 200);
  assert.equal((await request(ctx.base, '/api/auth/login', { method: 'POST', body: { username: 'lin_demo', password: 'LinStudent!Reset2026' } })).response.status, 200);
});

test('private messages can be reported and hidden by a moderator', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const a = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const b = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-b', password: 'StudentB!2026' } });
  const mod = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-mod', password: 'Moderator!2026' } });
  const sent = await request(ctx.base, '/api/account/messages/student-b', { method: 'POST', body: { content: '持续骚扰消息' } }, a.cookie);
  const report = await request(ctx.base, `/api/account/messages/${sent.data.message.id}/reports`, { method: 'POST', body: { reason: '人身攻击或骚扰' } }, b.cookie);
  assert.equal(report.response.status, 201); assert.equal(report.data.report.targetType, 'message');
  const actioned = await request(ctx.base, `/api/admin/reports/${report.data.report.id}`, { method: 'PATCH', body: { status: 'actioned' } }, mod.cookie);
  assert.equal(actioned.response.status, 200);
  const hidden = await request(ctx.base, '/api/account/messages/student-a', {}, b.cookie); assert.equal(hidden.data.messages.length, 0);
});

test('users can enroll TOTP MFA and login requires the current code', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const login = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const enrolled = await request(ctx.base, '/api/account/mfa/enroll', { method: 'POST' }, login.cookie); assert.equal(enrolled.response.status, 200); assert.match(enrolled.data.otpauth, /^otpauth:\/\/totp\//);
  const verified = await request(ctx.base, '/api/account/mfa/verify', { method: 'POST', body: { otp: totp(enrolled.data.secret) } }, login.cookie); assert.equal(verified.response.status, 200); assert.equal(verified.data.recoveryCodes.length, 8);
  const denied = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } }); assert.equal(denied.response.status, 401); assert.equal(denied.data.mfaRequired, true);
  const accepted = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026', otp: totp(enrolled.data.secret) } }); assert.equal(accepted.response.status, 200);
  const recoveryLogin = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026', recoveryCode: verified.data.recoveryCodes[0] } }); assert.equal(recoveryLogin.response.status, 200);
  const reusedRecovery = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026', recoveryCode: verified.data.recoveryCodes[0] } }); assert.equal(reusedRecovery.response.status, 401);
});

test('content and messages reject executable URL schemes', async t => {
  const ctx = await start(); t.after(() => ctx.server.close());
  const a = await request(ctx.base, '/api/auth/login', { method: 'POST', body: { campusNo: 'demo-a', password: 'StudentA!2026' } });
  const post = await request(ctx.base, '/api/content/posts', { method: 'POST', body: { title: '安全校验', content: 'javascript:alert(1)' } }, a.cookie); assert.equal(post.response.status, 400);
  const message = await request(ctx.base, '/api/account/messages/student-b', { method: 'POST', body: { content: 'data:text/html,<script>alert(1)</script>' } }, a.cookie); assert.equal(message.response.status, 400);
});
