const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { hashPassword, verifyPassword } = require('./auth-service.cjs');
const { createPostgresRepository } = require('./postgres-repository.cjs');

function json(res, status, value) { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)); }
function staticFile(res, file, type) { try { res.writeHead(200, { 'content-type': type }); res.end(fs.readFileSync(file)); } catch { json(res, 404, { error: 'not found' }); } }
function readBody(req) { return new Promise((resolve, reject) => { let raw = ''; req.on('data', chunk => { raw += chunk; if (raw.length > 32_000) reject(new Error('body too large')); }); req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('invalid json')); } }); req.on('error', reject); }); }
function cookie(req) { const item = (req.headers.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith('bbs_session=')); return item ? decodeURIComponent(item.slice('bbs_session='.length)) : null; }
function digest(token) { return crypto.createHash('sha256').update(token, 'utf8').digest(); }
function evidence(text) { const value = String(text || ''); return { hash: crypto.createHash('sha256').update(value, 'utf8').digest('hex'), excerpt: value.slice(0, 200) }; }
function publicUser(user) { return { id: user.id, username: user.username, displayName: user.display_name, department: user.department, identityType: user.identity_type, status: user.status, roles: user.roles || [] }; }
function trustedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  try {
    const parsed = new URL(origin);
    const host = String(req.headers.host || '127.0.0.1:8788');
    return ['http:', 'https:'].includes(parsed.protocol) && parsed.host === host;
  } catch { return false; }
}

function createPostgresAuthServer(pool) {
  const repo = createPostgresRepository(pool);
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (!trustedOrigin(req)) return json(res, 403, { error: '不接受当前来源的变更请求' });
      if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, database: 'postgresql' });
      if (req.method === 'GET' && url.pathname === '/') return staticFile(res, path.join(__dirname, '..', '..', 'assets', 'UI原型', 'index.html'), 'text/html; charset=utf-8');
      if (req.method === 'GET' && url.pathname === '/culture.js') return staticFile(res, path.join(__dirname, '..', '..', 'assets', 'UI原型', 'culture.js'), 'text/javascript; charset=utf-8');
      if (req.method === 'POST' && url.pathname === '/api/auth/register') {
        const input = await readBody(req); const username = String(input.username || '').trim(); const password = String(input.password || '');
        if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(username) || password.length < 10 || password.length > 128) return json(res, 400, { error: '账号名或密码格式无效' });
        const existing = await repo.findByUsername(username); if (existing) return json(res, 409, { error: '账号名已存在' });
        const user = await repo.registerFromIdentity(input, { username, passwordHash: hashPassword(password) }); return json(res, 201, { user: publicUser(user) });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/login') {
        const input = await readBody(req); const user = await repo.findByUsername(String(input.username || '').trim());
        if (user?.locked_until && new Date(user.locked_until).getTime() > Date.now()) return json(res, 429, { error: '账号暂时锁定，请稍后再试' });
        if (!user || user.status !== 'active' || !verifyPassword(String(input.password || ''), user.password_hash)) {
          const state = user && await repo.recordLoginFailure(user.username);
          return json(res, state?.locked_until ? 429 : 401, { error: state?.locked_until ? '账号暂时锁定，请稍后再试' : '账号或密码错误' });
        }
        await repo.resetLoginFailures(user.id);
        const token = crypto.randomBytes(32).toString('base64url'); await repo.createSession({ id: crypto.randomUUID(), userId: user.id, tokenDigest: digest(token), expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000) });
        res.setHeader('set-cookie', `bbs_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`); return json(res, 200, { user: publicUser(user) });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/password-reset/request') {
        const input = await readBody(req); const identity = { campusNo: String(input.campusNo || '').trim(), name: String(input.name || '').trim(), department: String(input.department || '').trim(), identityType: String(input.identityType || '').trim() };
        const verified = await repo.findVerifiedIdentity(identity); const user = verified && await repo.findByCampusNo(identity.campusNo);
        if (!user) return json(res, 202, { ok: true });
        const token = crypto.randomBytes(32).toString('base64url'); await repo.createPasswordReset(user.id, digest(token), new Date(Date.now() + 15 * 60 * 1000));
        return json(res, 202, { ok: true, demoToken: token });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/password-reset/confirm') {
        const input = await readBody(req); const password = String(input.newPassword || ''); if (password.length < 10 || password.length > 128) return json(res, 400, { error: '密码长度无效' });
        const reset = await repo.consumePasswordReset(digest(String(input.token || ''))); if (!reset) return json(res, 400, { error: '重置令牌无效或已过期' });
        await repo.updatePassword(reset.user_id, hashPassword(password)); await repo.revokeSessions(reset.user_id); return json(res, 200, { ok: true });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/password') {
        if (!session) return json(res, 401, { error: '未登录' });
        const input = await readBody(req); const currentPassword = String(input.currentPassword || ''); const newPassword = String(input.newPassword || '');
        const user = await repo.findByUsername(session.username);
        if (!user || !verifyPassword(currentPassword, user.password_hash)) return json(res, 400, { error: '当前密码错误' });
        if (newPassword.length < 10 || newPassword.length > 128) return json(res, 400, { error: '新密码长度无效' });
        await repo.updatePassword(session.user_id, hashPassword(newPassword)); await repo.revokeSessions(session.user_id); return json(res, 200, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/api/auth/me') {
        const token = cookie(req); const session = token && await repo.findActiveSession(digest(token)); return session ? json(res, 200, { user: publicUser({ id: session.user_id, username: session.username, status: session.status, roles: session.roles }) }) : json(res, 401, { error: '未登录' });
      }
      const sessionToken = cookie(req); const session = sessionToken && await repo.findActiveSession(digest(sessionToken));
      if (req.method === 'GET' && url.pathname === '/api/account/sessions') { if (!session) return json(res, 401, { error: '未登录' }); return json(res, 200, { sessions: await repo.listSessions(session.user_id) }); }
      if (req.method === 'POST' && url.pathname === '/api/account/sessions/revoke-others') { if (!session) return json(res, 401, { error: '未登录' }); return json(res, 200, { revoked: await repo.revokeOtherSessions(session.user_id, session.id) }); }
      const messageReportMatch = url.pathname.match(/^\/api\/account\/messages\/([^/]+)\/reports$/);
      if (req.method === 'POST' && messageReportMatch) {
        if (!session) return json(res, 401, { error: '未登录' });
        const input = await readBody(req); const reason = String(input.reason || '').trim(); const content = String(input.content || input.evidence || '');
        if (!reason || !content) return json(res, 400, { error: '举报分类和证据内容不能为空' });
        const highRisk = ['开盒、人肉或隐私泄露', '威胁、诈骗或紧急安全'].includes(reason); const captured = evidence(content);
        const report = await repo.createReport({ id: crypto.randomUUID(), reporterId: session.user_id, targetType: 'message', targetId: messageReportMatch[1], reason, evidenceHash: captured.hash, evidenceExcerpt: captured.excerpt, severity: highRisk ? 'high' : 'normal' });
        return json(res, 201, { report });
      }
      if (req.method === 'GET' && url.pathname === '/api/content/posts') return json(res, 200, { posts: await repo.listVisiblePosts() });
      if (req.method === 'POST' && url.pathname === '/api/content/posts') {
        if (!session) return json(res, 401, { error: '未登录' });
        const input = await readBody(req); const title = String(input.title || '').trim(); const body = String(input.content || input.body || '').trim();
        if (title.length < 1 || title.length > 80 || body.length < 1 || body.length > 3000) return json(res, 400, { error: '帖子标题或正文长度无效' });
        const post = await repo.createPost({ id: crypto.randomUUID(), authorId: session.user_id, boardId: input.boardId || '10000000-0000-0000-0000-000000000001', title, body }); return json(res, 201, { post });
      }
      const replyMatch = url.pathname.match(/^\/api\/content\/posts\/([^/]+)\/replies$/);
      if (req.method === 'POST' && replyMatch) {
        if (!session) return json(res, 401, { error: '未登录' });
        const input = await readBody(req); const body = String(input.content || input.body || '').trim();
        if (body.length < 1 || body.length > 1000) return json(res, 400, { error: '回复长度无效' });
        const reply = await repo.createReply({ id: crypto.randomUUID(), postId: replyMatch[1], authorId: session.user_id, parentReplyId: input.parentReplyId || null, body }); return json(res, 201, { reply });
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/content/posts/') && url.pathname.endsWith('/reports') && !url.pathname.includes('/replies/')) {
        if (!session) return json(res, 401, { error: '未登录' });
        const postId = url.pathname.split('/')[4]; const input = await readBody(req); const reason = String(input.reason || '').trim(); const content = String(input.content || input.evidence || '');
        if (!reason || !content) return json(res, 400, { error: '举报分类和证据内容不能为空' });
        const highRisk = ['开盒、人肉或隐私泄露', '威胁、诈骗或紧急安全'].includes(reason); const report = await repo.createReport({ id: crypto.randomUUID(), reporterId: session.user_id, targetType: 'post', targetId: postId, reason, evidenceHash: evidence(content).hash, evidenceExcerpt: evidence(content).excerpt, severity: highRisk ? 'high' : 'normal' });
        return json(res, 201, { report });
      }
      const replyReportMatch = url.pathname.match(/^\/api\/content\/posts\/([^/]+)\/replies\/([^/]+)\/reports$/);
      if (req.method === 'POST' && replyReportMatch) {
        if (!session) return json(res, 401, { error: '未登录' });
        const input = await readBody(req); const reason = String(input.reason || '').trim(); const content = String(input.content || input.evidence || '');
        if (!reason || !content) return json(res, 400, { error: '举报分类和证据内容不能为空' });
        const highRisk = ['开盒、人肉或隐私泄露', '威胁、诈骗或紧急安全'].includes(reason); const captured = evidence(content);
        const report = await repo.createReport({ id: crypto.randomUUID(), reporterId: session.user_id, targetType: 'reply', targetId: replyReportMatch[2], reason, evidenceHash: captured.hash, evidenceExcerpt: captured.excerpt, severity: highRisk ? 'high' : 'normal' });
        return json(res, 201, { report });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/reports') {
        if (!session || !(session.roles || []).some(role => ['moderator', 'admin'].includes(role))) return json(res, 403, { error: '需要 moderator 角色' });
        return json(res, 200, { reports: await repo.listReports() });
      }
      const reportMatch = url.pathname.match(/^\/api\/admin\/reports\/([^/]+)$/);
      if (req.method === 'PATCH' && reportMatch) {
        if (!session || !(session.roles || []).some(role => ['moderator', 'admin'].includes(role))) return json(res, 403, { error: '需要 moderator 角色' });
        const input = await readBody(req); if (!['dismissed', 'actioned'].includes(input.status)) return json(res, 400, { error: 'status 必须是 dismissed 或 actioned' });
        return json(res, 200, { report: await repo.actionReport({ reportId: reportMatch[1], moderatorId: session.user_id, status: input.status, reason: String(input.reason || '版主处理') }) });
      }
      const peerMatch = url.pathname.match(/^\/api\/account\/messages\/([^/]+)$/);
      if (peerMatch && !session) return json(res, 401, { error: '未登录' });
      if (req.method === 'POST' && peerMatch) {
        if (await repo.isBlocked(session.user_id, peerMatch[1])) return json(res, 403, { error: '双方存在屏蔽关系' });
        const input = await readBody(req); const body = String(input.content || '').trim(); if (body.length < 1 || body.length > 2000) return json(res, 400, { error: '私信长度无效' });
        const message = await repo.createMessage({ id: crypto.randomUUID(), senderId: session.user_id, recipientId: peerMatch[1], body }); await repo.createNotification({ id: crypto.randomUUID(), userId: peerMatch[1], type: 'message', sourceId: message.id }); return json(res, 201, { message });
      }
      if (req.method === 'GET' && peerMatch) return json(res, 200, { messages: await repo.listMessages(session.user_id, peerMatch[1]) });
      if (req.method === 'GET' && url.pathname === '/api/account/notifications') { if (!session) return json(res, 401, { error: '未登录' }); return json(res, 200, { notifications: await repo.listNotifications(session.user_id) }); }
      const notificationMatch = url.pathname.match(/^\/api\/account\/notifications\/([^/]+)\/read$/);
      if (req.method === 'POST' && notificationMatch) { if (!session) return json(res, 401, { error: '未登录' }); const notification = await repo.markNotificationRead(notificationMatch[1], session.user_id); return notification ? json(res, 200, { notification }) : json(res, 404, { error: '通知不存在' }); }
      const blockMatch = url.pathname.match(/^\/api\/account\/blocks\/([^/]+)$/);
      if (blockMatch && !session) return json(res, 401, { error: '未登录' });
      if (req.method === 'PUT' && blockMatch) { await repo.setBlock(session.user_id, blockMatch[1], true); return json(res, 200, { blocked: true }); }
      if (req.method === 'DELETE' && blockMatch) { await repo.setBlock(session.user_id, blockMatch[1], false); return json(res, 200, { blocked: false }); }
      if (req.method === 'POST' && url.pathname === '/api/account/appeals') {
        if (!session) return json(res, 401, { error: '未登录' }); const input = await readBody(req); const reason = String(input.reason || '').trim(); if (reason.length < 5 || reason.length > 500) return json(res, 400, { error: '申诉理由长度无效' }); return json(res, 201, { appeal: await repo.createAppeal({ id: crypto.randomUUID(), userId: session.user_id, reason }) });
      }
      if (req.method === 'GET' && url.pathname === '/api/account/appeals') { if (!session) return json(res, 401, { error: '未登录' }); return json(res, 200, { appeals: await repo.listAppeals(session.user_id) }); }
      const accountStatusMatch = url.pathname.match(/^\/api\/admin\/accounts\/([^/]+)\/status$/);
      if (req.method === 'PATCH' && accountStatusMatch) {
        if (!session || !(session.roles || []).some(role => ['moderator', 'admin'].includes(role))) return json(res, 403, { error: '需要 moderator 角色' }); const input = await readBody(req); if (!['active', 'restricted'].includes(input.status)) return json(res, 400, { error: 'status 必须是 active 或 restricted' }); return json(res, 200, { user: await repo.setAccountStatus(accountStatusMatch[1], input.status, String(input.reason || '').trim() || null) });
      }
      const appealReviewMatch = url.pathname.match(/^\/api\/admin\/appeals\/([^/]+)$/);
      if (req.method === 'POST' && appealReviewMatch) {
        if (!session || !(session.roles || []).some(role => ['moderator', 'admin'].includes(role))) return json(res, 403, { error: '需要 moderator 角色' }); const input = await readBody(req); if (!['approved', 'rejected'].includes(input.decision)) return json(res, 400, { error: 'decision 无效' }); return json(res, 200, { appeal: await repo.reviewAppeal(appealReviewMatch[1], session.user_id, input.decision) });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/appeals') { if (!session || !(session.roles || []).some(role => ['moderator', 'admin'].includes(role))) return json(res, 403, { error: '需要 moderator 角色' }); return json(res, 200, { appeals: await repo.listAppeals() }); }
      if (req.method === 'GET' && url.pathname === '/api/admin/audit') { if (!session || !(session.roles || []).some(role => ['moderator', 'admin'].includes(role))) return json(res, 403, { error: '需要 moderator 角色' }); return json(res, 200, { events: await repo.listAudit() }); }
      if (req.method === 'GET' && url.pathname === '/api/admin/audit/export') { if (!session || !(session.roles || []).includes('admin')) return json(res, 403, { error: '需要 admin 角色' }); return json(res, 200, { exportedAt: new Date().toISOString(), events: await repo.listAudit() }); }
      if (req.method === 'GET' && url.pathname === '/api/account/data') { if (!session) return json(res, 401, { error: '未登录' }); return json(res, 200, await repo.exportAccount(session.user_id)); }
      if (req.method === 'DELETE' && url.pathname === '/api/account') { if (!session) return json(res, 401, { error: '未登录' }); const input = await readBody(req); if (String(input.confirmUsername || '') !== session.username) return json(res, 400, { error: '请确认账号名' }); const result = await repo.deleteAccount(session.user_id); res.setHeader('set-cookie', 'bbs_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return json(res, 200, result); }
      if (req.method === 'POST' && url.pathname === '/api/auth/logout') { const token = cookie(req); if (token) { const session = await repo.findActiveSession(digest(token)); if (session) await repo.revokeSessions(session.user_id); } res.setHeader('set-cookie', 'bbs_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return json(res, 200, { ok: true }); }
      return json(res, 404, { error: 'not found' });
    } catch (error) { return json(res, error.code === 'IDENTITY_NOT_FOUND' ? 400 : 500, { error: error.message }); }
  });
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
  const { Pool } = require('pg'); const server = createPostgresAuthServer(new Pool({ connectionString: process.env.DATABASE_URL, max: 10 })); const port = Number(process.env.POSTGRES_PORT || 8788);
  server.listen(port, '127.0.0.1', () => console.log(`Campus BBS PostgreSQL auth service listening on http://127.0.0.1:${port}`));
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { createPostgresAuthServer, trustedOrigin };
