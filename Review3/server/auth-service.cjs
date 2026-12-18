const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROLES = new Set(['student', 'moderator', 'admin']);
const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60 * 1000;
const HIGH_RISK_REPORTS = new Set(['开盒、人肉或隐私泄露', '威胁、诈骗或紧急安全']);
const REPORT_REASONS = ['开盒、人肉或隐私泄露', '隐私泄露', '人身攻击或骚扰', '威胁、诈骗或紧急安全', '垃圾或重复内容', '其他社区规范问题'];
const DEMO_CAMPUS_DIRECTORY = [
  { campusNo: '20260001', name: '林同学', department: '计算机学院', identityType: 'undergraduate', accountStatus: 'enrolled' },
  { campusNo: '20260002', name: '周同学', department: '人文学院', identityType: 'undergraduate', accountStatus: 'enrolled' },
  { campusNo: '20260003', name: '陈老师', department: '计算机学院', identityType: 'faculty', accountStatus: 'employed' },
];

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const digest = crypto.scryptSync(password, salt, 32).toString('hex');
  return `scrypt$${salt}$${digest}`;
}

function verifyPassword(password, encoded) {
  const [, salt, expected] = String(encoded).split('$');
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

function evidenceFor(content) {
  const text = String(content || '');
  return { contentHash: crypto.createHash('sha256').update(text, 'utf8').digest('hex'), excerpt: text.slice(0, 200), capturedAt: new Date().toISOString() };
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function hashRecoveryCode(code) {
  return crypto.createHash('sha256').update(String(code), 'utf8').digest('hex');
}

function recoveryCodes() {
  return Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex').toUpperCase());
}

function base32Decode(value) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; const clean = String(value || '').toUpperCase().replace(/=+$/, '');
  for (const char of clean) { const index = alphabet.indexOf(char); if (index < 0) throw new Error('invalid base32'); bits += index.toString(2).padStart(5, '0'); }
  const bytes = []; for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(bytes);
}

function totp(secret, at = Date.now()) {
  const counter = Math.floor(at / 30_000); const counterBuffer = Buffer.alloc(8); counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', base32Decode(secret)).update(counterBuffer).digest(); const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

function containsUnsafeLink(text) {
  return /(?:javascript|vbscript):|data:text\/html|data:application\/javascript/i.test(String(text || ''));
}

function createState(options = {}) {
  const now = new Date().toISOString();
  return {
    users: [
      { id: 'student-a', username: 'student_a', campusNo: 'demo-a', displayName: '同学 A', passwordHash: hashPassword('StudentA!2026'), roles: ['student'], status: 'active', failedAttempts: 0, lockedUntil: null, createdAt: now },
      { id: 'student-b', username: 'student_b', campusNo: 'demo-b', displayName: '同学 B', passwordHash: hashPassword('StudentB!2026'), roles: ['student'], status: 'active', failedAttempts: 0, lockedUntil: null, createdAt: now },
      { id: 'moderator-demo', username: 'moderator_demo', campusNo: 'demo-mod', displayName: '版主演示账号', passwordHash: hashPassword('Moderator!2026'), roles: ['student', 'moderator'], status: 'active', failedAttempts: 0, lockedUntil: null, createdAt: now },
      { id: 'admin-demo', username: 'admin_demo', campusNo: 'demo-admin', displayName: '管理员演示账号', passwordHash: hashPassword('Admin!2026'), roles: ['student', 'admin'], status: 'active', failedAttempts: 0, lockedUntil: null, createdAt: now },
    ],
    sessions: new Map(),
    rateLimits: new Map(),
    appeals: [],
    audit: [],
    posts: [],
    reports: [],
    blocks: [],
    messages: [],
    notifications: [],
    passwordResets: [],
    persistPath: options.persistPath || null,
  };
}

function saveState(state) {
  if (!state.persistPath) return;
  const snapshot = { users: state.users, appeals: state.appeals, audit: state.audit, posts: state.posts, reports: state.reports, blocks: state.blocks, messages: state.messages, notifications: state.notifications, passwordResets: state.passwordResets };
  fs.mkdirSync(path.dirname(state.persistPath), { recursive: true });
  const temp = `${state.persistPath}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(snapshot, null, 2), 'utf8');
  fs.renameSync(temp, state.persistPath);
}

function loadState(persistPath) {
  const state = createState({ persistPath });
  try {
    const saved = JSON.parse(fs.readFileSync(persistPath, 'utf8'));
    if (Array.isArray(saved.users) && Array.isArray(saved.appeals) && Array.isArray(saved.audit) && Array.isArray(saved.posts)) {
      state.users = saved.users; state.appeals = saved.appeals; state.audit = saved.audit; state.posts = saved.posts; state.reports = Array.isArray(saved.reports) ? saved.reports : [];
      state.blocks = Array.isArray(saved.blocks) ? saved.blocks : []; state.messages = Array.isArray(saved.messages) ? saved.messages : []; state.notifications = Array.isArray(saved.notifications) ? saved.notifications : []; state.passwordResets = Array.isArray(saved.passwordResets) ? saved.passwordResets : [];
    }
  } catch { saveState(state); }
  return state;
}

function audit(state, event) {
  state.audit.push({ id: crypto.randomUUID(), at: new Date().toISOString(), ...event });
}

function notifyModerators(state, notification) {
  for (const moderator of state.users.filter(user => user.status === 'active' && user.roles.includes('moderator'))) {
    state.notifications.push({ id: crypto.randomUUID(), userId: moderator.id, ...notification, readAt: null, createdAt: new Date().toISOString() });
  }
}

function notifyUser(state, userId, notification) {
  if (!userId || userId.startsWith('deleted-')) return;
  state.notifications.push({ id: crypto.randomUUID(), userId, ...notification, readAt: null, createdAt: new Date().toISOString() });
}

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function staticFile(res, file, type) {
  try { res.writeHead(200, { 'content-type': type }); res.end(fs.readFileSync(file)); }
  catch { json(res, 404, { error: 'not found' }); }
}

function body(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > 32_000) reject(new Error('body too large')); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('invalid json')); } });
    req.on('error', reject);
  });
}

function cookie(req, name) {
  const value = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : null;
}

function sessionUser(state, req) {
  const token = cookie(req, 'bbs_session');
  const session = token && state.sessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) { state.sessions.delete(token); return null; }
  return state.users.find(user => user.id === session.userId) || null;
}

function revokeUserSessions(state, userId) {
  for (const [token, session] of state.sessions.entries()) if (session.userId === userId) state.sessions.delete(token);
}

function requireRole(user, role) {
  return Boolean(user && user.roles.includes(role));
}

function canWrite(user) {
  return Boolean(user && user.status === 'active');
}

function allowRate(state, userId, action, limit, windowMs = 60_000) {
  const key = `${userId}:${action}`;
  const now = Date.now();
  const recent = (state.rateLimits.get(key) || []).filter(at => now - at < windowMs);
  if (recent.length >= limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000)) };
  recent.push(now); state.rateLimits.set(key, recent); return { ok: true };
}

function rateLimited(res, result) {
  if (result.ok) return false;
  res.setHeader('retry-after', String(result.retryAfter));
  json(res, 429, { error: '操作频率过高，请稍后重试', retryAfter: result.retryAfter });
  return true;
}

function validMutationOrigin(req) {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return true;
  const origin = req.headers.origin;
  return !origin || origin === 'http://127.0.0.1:8787' || origin === 'http://localhost:8787';
}

function publicUser(user) {
  return { id: user.id, username: user.username, displayName: user.displayName, roles: user.roles, status: user.status, restrictionReason: user.restrictionReason || null, lockedUntil: user.lockedUntil };
}

function demoIdentity(input) {
  const campusNo = String(input.campusNo || '').trim();
  const name = String(input.name || '').trim();
  const department = String(input.department || '').trim();
  const identityType = String(input.identityType || '').trim();
  return DEMO_CAMPUS_DIRECTORY.find(item => item.campusNo === campusNo && item.name === name && item.department === department && item.identityType === identityType && ['enrolled', 'employed'].includes(item.accountStatus));
}

function createServer(state = createState()) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (!validMutationOrigin(req)) return json(res, 403, { error: '请求来源不被允许' });
      if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true });
      if (req.method === 'GET' && url.pathname === '/') return staticFile(res, path.join(__dirname, '..', '..', 'assets', 'UI原型', 'index.html'), 'text/html; charset=utf-8');
      if (req.method === 'GET' && url.pathname === '/culture.js') return staticFile(res, path.join(__dirname, '..', '..', 'assets', 'UI原型', 'culture.js'), 'text/javascript; charset=utf-8');
      if (req.method === 'POST' && url.pathname === '/api/auth/register') {
        const input = await body(req); const identity = demoIdentity(input); const username = String(input.username || '').trim(); const password = String(input.password || '');
        if (!identity) return json(res, 400, { error: '校园身份信息校验失败' });
        if (!/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(username)) return json(res, 400, { error: '账号名需为 4–32 位字母、数字或下划线，且以字母开头' });
        if (password.length < 10 || password.length > 128) return json(res, 400, { error: '密码需为 10–128 个字符' });
        if (state.users.some(user => user.username === username)) return json(res, 409, { error: '账号名已存在' });
        if (state.users.some(user => user.campusNo === identity.campusNo)) return json(res, 409, { error: '该校园身份已注册' });
        const user = { id: crypto.randomUUID(), username, campusNo: identity.campusNo, displayName: identity.name, department: identity.department, identityType: identity.identityType, passwordHash: hashPassword(password), roles: ['student'], status: 'active', failedAttempts: 0, lockedUntil: null, createdAt: new Date().toISOString() };
        state.users.push(user); audit(state, { actorId: user.id, action: 'auth.registered', targetId: user.id, result: 'success', source: 'demo-campus-identity' }); saveState(state);
        return json(res, 201, { user: publicUser(user) });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/password-reset/request') {
        const input = await body(req); const campusNo = String(input.campusNo || '').trim();
        if (rateLimited(res, allowRate(state, `reset:${req.socket.remoteAddress || 'unknown'}:${campusNo}`, 'request', 3, 10 * 60_000))) return;
        const identity = demoIdentity(input); const user = identity ? state.users.find(item => item.campusNo === identity.campusNo) : state.users.find(item => item.campusNo === campusNo && campusNo.startsWith('demo-'));
        let demoToken = null;
        if (user && user.status === 'active') {
          const token = crypto.randomBytes(32).toString('base64url'); state.passwordResets = state.passwordResets.filter(item => item.userId !== user.id && item.expiresAt > Date.now());
          state.passwordResets.push({ userId: user.id, tokenHash: hashResetToken(token), expiresAt: Date.now() + 15 * 60_000, createdAt: new Date().toISOString() });
          audit(state, { actorId: user.id, action: 'auth.password.reset.requested', targetId: user.id, result: 'success' }); saveState(state);
          if (process.env.NODE_ENV !== 'production') demoToken = token;
        }
        const response = { accepted: true, message: '如果账号存在，重置指引将发送到已验证渠道。' };
        if (demoToken) response.demoToken = demoToken;
        return json(res, 202, response);
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/password-reset/confirm') {
        const input = await body(req); const token = String(input.token || ''); const newPassword = String(input.newPassword || '');
        const reset = state.passwordResets.find(item => item.tokenHash === hashResetToken(token) && item.expiresAt > Date.now());
        if (!reset) return json(res, 400, { error: '重置令牌无效或已过期' });
        if (newPassword.length < 10 || newPassword.length > 128) return json(res, 400, { error: '新密码需为 10–128 个字符' });
        const user = state.users.find(item => item.id === reset.userId); if (!user || user.status !== 'active') return json(res, 400, { error: '账号当前不能重置密码' });
        user.passwordHash = hashPassword(newPassword); user.passwordChangedAt = new Date().toISOString(); state.passwordResets = state.passwordResets.filter(item => item !== reset); revokeUserSessions(state, user.id);
        audit(state, { actorId: user.id, action: 'auth.password.reset.completed', targetId: user.id, result: 'success' }); saveState(state); return json(res, 200, { ok: true });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/login') {
        const input = await body(req);
        const user = state.users.find(item => item.username === input.username || item.campusNo === input.campusNo);
        if (!user) return json(res, 401, { error: '账号或密码错误' });
        if (user.lockedUntil && user.lockedUntil > Date.now()) return json(res, 423, { error: '登录失败次数过多，账号暂时锁定', lockedUntil: user.lockedUntil });
        if (!verifyPassword(String(input.password || ''), user.passwordHash)) {
          user.failedAttempts += 1;
          if (user.failedAttempts >= LOCK_AFTER) user.lockedUntil = Date.now() + LOCK_MS;
          audit(state, { actorId: user.id, action: 'auth.login.failed', targetId: user.id, result: 'failed', reason: 'invalid-credentials' });
          saveState(state);
          return json(res, user.lockedUntil ? 423 : 401, { error: user.lockedUntil ? '登录失败次数过多，账号暂时锁定' : '账号或密码错误', lockedUntil: user.lockedUntil });
        }
        if (user.status !== 'active') return json(res, 403, { error: '账号当前不可登录', status: user.status });
        if (user.mfaEnabled) {
          const otp = String(input.otp || ''); const recoveryCode = String(input.recoveryCode || '').toUpperCase();
          const validOtp = otp && totp(user.mfaSecret) === otp;
          const recoveryIndex = Array.isArray(user.mfaRecoveryHashes) ? user.mfaRecoveryHashes.indexOf(hashRecoveryCode(recoveryCode)) : -1;
          if (!validOtp && recoveryIndex < 0) return json(res, 401, { error: '需要有效的一次性验证码或恢复码', mfaRequired: true });
          if (recoveryIndex >= 0) user.mfaRecoveryHashes.splice(recoveryIndex, 1);
        }
        user.failedAttempts = 0; user.lockedUntil = null;
        const token = crypto.randomBytes(32).toString('base64url');
        state.sessions.set(token, { id: crypto.randomUUID(), userId: user.id, createdAt: new Date().toISOString(), expiresAt: Date.now() + 8 * 60 * 60 * 1000 });
        audit(state, { actorId: user.id, action: 'auth.login.success', targetId: user.id, result: 'success' });
        saveState(state);
        res.setHeader('set-cookie', `bbs_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`);
        return json(res, 200, { user: publicUser(user) });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
        const user = sessionUser(state, req); const token = cookie(req, 'bbs_session');
        if (token) state.sessions.delete(token);
        if (user) audit(state, { actorId: user.id, action: 'auth.logout', targetId: user.id, result: 'success' });
        saveState(state);
        res.setHeader('set-cookie', 'bbs_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
        return json(res, 200, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/api/auth/me') {
        const user = sessionUser(state, req);
        return user ? json(res, 200, { user: publicUser(user) }) : json(res, 401, { error: '未登录' });
      }
      if (req.method === 'POST' && url.pathname === '/api/account/mfa/enroll') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const secret = crypto.randomBytes(20).toString('base64').replace(/[^A-Z2-7]/gi, '').slice(0, 32).toUpperCase(); user.mfaPendingSecret = secret; saveState(state);
        return json(res, 200, { secret, otpauth: `otpauth://totp/Campus-BBS:${encodeURIComponent(user.campusNo)}?secret=${secret}&issuer=Campus-BBS` });
      }
      if (req.method === 'POST' && url.pathname === '/api/account/mfa/verify') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const input = await body(req); if (!user.mfaPendingSecret || totp(user.mfaPendingSecret) !== String(input.otp || '')) return json(res, 400, { error: '验证码无效' });
        user.mfaSecret = user.mfaPendingSecret; user.mfaPendingSecret = null; user.mfaEnabled = true; const plainRecoveryCodes = recoveryCodes(); user.mfaRecoveryHashes = plainRecoveryCodes.map(hashRecoveryCode); revokeUserSessions(state, user.id); audit(state, { actorId: user.id, action: 'auth.mfa.enabled', targetId: user.id, result: 'success' }); saveState(state);
        res.setHeader('set-cookie', 'bbs_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return json(res, 200, { enabled: true, recoveryCodes: plainRecoveryCodes });
      }
      if (req.method === 'GET' && url.pathname === '/api/account/sessions') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const current = cookie(req, 'bbs_session');
        const sessions = [...state.sessions.entries()].filter(([, session]) => session.userId === user.id).map(([token, session]) => ({ id: session.id, createdAt: session.createdAt, expiresAt: new Date(session.expiresAt).toISOString(), current: token === current }));
        return json(res, 200, { sessions });
      }
      if (req.method === 'POST' && url.pathname === '/api/account/sessions/revoke-all') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        revokeUserSessions(state, user.id); audit(state, { actorId: user.id, action: 'auth.sessions.revoked_all', targetId: user.id, result: 'success' }); saveState(state);
        res.setHeader('set-cookie', 'bbs_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return json(res, 200, { revoked: true });
      }
      const messageMatch = url.pathname.match(/^\/api\/account\/messages\/([^/]+)$/);
      if (req.method === 'GET' && messageMatch) {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const peerId = messageMatch[1]; if (!state.users.some(item => item.id === peerId)) return json(res, 404, { error: '账号不存在' });
        const blocked = state.blocks.some(item => (item.blockerId === user.id && item.blockedId === peerId) || (item.blockerId === peerId && item.blockedId === user.id));
        if (blocked) return json(res, 403, { error: '该会话已被屏蔽' });
        return json(res, 200, { messages: state.messages.filter(item => !item.hidden && ((item.senderId === user.id && item.recipientId === peerId) || (item.senderId === peerId && item.recipientId === user.id))) });
      }
      if (req.method === 'POST' && messageMatch) {
        const user = sessionUser(state, req); if (!canWrite(user)) return json(res, 403, { error: '账号当前不能发消息' });
        const recipientId = messageMatch[1]; if (recipientId === user.id || !state.users.some(item => item.id === recipientId)) return json(res, 400, { error: '收件账号无效' });
        if (state.blocks.some(item => (item.blockerId === user.id && item.blockedId === recipientId) || (item.blockerId === recipientId && item.blockedId === user.id))) return json(res, 403, { error: '该账号已屏蔽消息' });
        if (rateLimited(res, allowRate(state, user.id, 'message', 20, 60 * 60_000))) return;
        const input = await body(req); const content = String(input.content || '').trim(); if (content.length < 1 || content.length > 2000) return json(res, 400, { error: '消息长度不合法' });
        if (containsUnsafeLink(content)) return json(res, 400, { error: '消息包含不允许的脚本链接' });
        const message = { id: crypto.randomUUID(), senderId: user.id, recipientId, content, createdAt: new Date().toISOString() }; state.messages.push(message);
        state.notifications.push({ id: crypto.randomUUID(), userId: recipientId, type: 'message', messageId: message.id, readAt: null, createdAt: message.createdAt });
        audit(state, { actorId: user.id, action: 'message.created', targetId: message.id, result: 'success' }); saveState(state); return json(res, 201, { message });
      }
      const messageReportMatch = url.pathname.match(/^\/api\/account\/messages\/([^/]+)\/reports$/);
      if (req.method === 'POST' && messageReportMatch) {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        if (!canWrite(user)) return json(res, 403, { error: '账号当前不能举报' });
        if (rateLimited(res, allowRate(state, user.id, 'report', 3, 10 * 60_000))) return;
        const message = state.messages.find(item => item.id === messageReportMatch[1]);
        if (!message || (message.senderId !== user.id && message.recipientId !== user.id)) return json(res, 404, { error: '消息不存在' });
        if (state.reports.some(item => item.targetType === 'message' && item.targetId === message.id && item.reporterId === user.id && item.status === 'pending')) return json(res, 409, { error: '你已经举报过这条消息' });
        const input = await body(req); const reason = String(input.reason || '').trim(); if (!REPORT_REASONS.includes(reason)) return json(res, 400, { error: '举报分类无效' });
        const report = { id: crypto.randomUUID(), targetType: 'message', targetId: message.id, reporterId: user.id, reason, severity: HIGH_RISK_REPORTS.has(reason) ? 'high' : 'normal', escalationStatus: HIGH_RISK_REPORTS.has(reason) ? 'escalated' : 'standard', evidence: evidenceFor(message.content), status: 'pending', createdAt: new Date().toISOString() };
        state.reports.push(report); notifyModerators(state, { type: 'report', reportId: report.id, severity: report.severity, message: report.severity === 'high' ? '收到高风险私信举报，需要优先处理' : '收到新的私信举报' }); audit(state, { actorId: user.id, action: 'report.created', targetId: report.id, targetType: 'message', result: 'success', reason, severity: report.severity }); saveState(state); return json(res, 201, { report });
      }
      if (req.method === 'GET' && url.pathname === '/api/account/notifications') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        return json(res, 200, { notifications: state.notifications.filter(item => item.userId === user.id).slice(-100).reverse() });
      }
      const notificationMatch = url.pathname.match(/^\/api\/account\/notifications\/([^/]+)\/read$/);
      if (req.method === 'POST' && notificationMatch) {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const notification = state.notifications.find(item => item.id === notificationMatch[1] && item.userId === user.id); if (!notification) return json(res, 404, { error: '通知不存在' });
        notification.readAt = new Date().toISOString(); saveState(state); return json(res, 200, { notification });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/password') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const input = await body(req); const currentPassword = String(input.currentPassword || ''); const newPassword = String(input.newPassword || '');
        if (!verifyPassword(currentPassword, user.passwordHash)) return json(res, 400, { error: '当前密码错误' });
        if (newPassword.length < 10 || newPassword.length > 128) return json(res, 400, { error: '新密码需为 10–128 个字符' });
        if (currentPassword === newPassword) return json(res, 400, { error: '新密码必须不同于当前密码' });
        user.passwordHash = hashPassword(newPassword); user.passwordChangedAt = new Date().toISOString();
        revokeUserSessions(state, user.id); audit(state, { actorId: user.id, action: 'auth.password.changed', targetId: user.id, result: 'success' }); saveState(state);
        res.setHeader('set-cookie', 'bbs_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
        return json(res, 200, { ok: true, user: publicUser(user) });
      }
      if (req.method === 'GET' && url.pathname === '/api/content/posts') {
        const user = sessionUser(state, req); const blocked = new Set(user ? state.blocks.filter(item => item.blockerId === user.id).map(item => item.blockedId) : []);
        const posts = state.posts.filter(post => !post.deleted && !post.hidden && !blocked.has(post.authorId)).map(post => ({ ...post, replies: (post.replies || []).filter(reply => !reply.deleted && !reply.hidden && !blocked.has(reply.authorId)) }));
        return json(res, 200, { posts });
      }
      if (req.method === 'POST' && url.pathname === '/api/content/posts') {
        const user = sessionUser(state, req); if (!canWrite(user)) return json(res, 403, { error: '账号当前不能发帖' });
        if (rateLimited(res, allowRate(state, user.id, 'post', 5))) return;
        const input = await body(req); const title = String(input.title || '').trim(); const content = String(input.content || '').trim();
        if (title.length < 1 || title.length > 80 || content.length < 1 || content.length > 3000) return json(res, 400, { error: '标题或正文长度不合法' });
        if (containsUnsafeLink(`${title}\n${content}`)) return json(res, 400, { error: '内容包含不允许的脚本链接' });
        const post = { id: crypto.randomUUID(), authorId: user.id, title, content, createdAt: new Date().toISOString(), deleted: false };
        state.posts.push(post); audit(state, { actorId: user.id, action: 'post.created', targetId: post.id, result: 'success' }); saveState(state);
        return json(res, 201, { post });
      }
      const postMatch = url.pathname.match(/^\/api\/content\/posts\/([^/]+)$/);
      if (req.method === 'PATCH' && postMatch) {
        const user = sessionUser(state, req); const post = state.posts.find(item => item.id === postMatch[1]);
        if (!post) return json(res, 404, { error: '帖子不存在' });
        if (!user || user.id !== post.authorId) return json(res, 403, { error: '只能编辑自己的帖子' });
        if (!canWrite(user)) return json(res, 403, { error: '账号当前不能编辑' });
        const input = await body(req); const title = String(input.title || '').trim(); const content = String(input.content || '').trim();
        if (title.length < 1 || title.length > 80 || content.length < 1 || content.length > 3000) return json(res, 400, { error: '标题或正文长度不合法' });
        post.title = title; post.content = content; post.updatedAt = new Date().toISOString(); audit(state, { actorId: user.id, action: 'post.updated', targetId: post.id, result: 'success' }); saveState(state);
        return json(res, 200, { post });
      }
      const replyMatch = url.pathname.match(/^\/api\/content\/posts\/([^/]+)\/replies$/);
      if (req.method === 'POST' && replyMatch) {
        const user = sessionUser(state, req); if (!canWrite(user)) return json(res, 403, { error: '账号当前不能回复' });
        if (rateLimited(res, allowRate(state, user.id, 'reply', 10))) return;
        const post = state.posts.find(item => item.id === replyMatch[1] && !item.deleted && !item.hidden); if (!post) return json(res, 404, { error: '帖子不存在' });
        const blocked = new Set(state.blocks.filter(item => item.blockerId === user.id).map(item => item.blockedId));
        if (blocked.has(post.authorId)) return json(res, 403, { error: '你已屏蔽该作者，不能继续互动' });
        const input = await body(req); const content = String(input.content || '').trim(); if (content.length < 1 || content.length > 1000) return json(res, 400, { error: '回复长度不合法' });
        if (containsUnsafeLink(content)) return json(res, 400, { error: '内容包含不允许的脚本链接' });
        const reply = { id: crypto.randomUUID(), authorId: user.id, content, createdAt: new Date().toISOString(), hidden: false, deleted: false }; post.replies = Array.isArray(post.replies) ? post.replies : []; post.replies.push(reply);
        audit(state, { actorId: user.id, action: 'reply.created', targetId: reply.id, result: 'success' }); saveState(state); return json(res, 201, { reply });
      }
      const blockMatch = url.pathname.match(/^\/api\/account\/blocks\/([^/]+)$/);
      if (req.method === 'PUT' && blockMatch) {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        if (user.id === blockMatch[1]) return json(res, 400, { error: '不能屏蔽自己' });
        if (!state.users.some(item => item.id === blockMatch[1])) return json(res, 404, { error: '账号不存在' });
        if (!state.blocks.some(item => item.blockerId === user.id && item.blockedId === blockMatch[1])) state.blocks.push({ blockerId: user.id, blockedId: blockMatch[1], createdAt: new Date().toISOString() });
        audit(state, { actorId: user.id, action: 'account.block.created', targetId: blockMatch[1], result: 'success' }); saveState(state); return json(res, 200, { blocked: true });
      }
      if (req.method === 'DELETE' && blockMatch) {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        state.blocks = state.blocks.filter(item => !(item.blockerId === user.id && item.blockedId === blockMatch[1]));
        audit(state, { actorId: user.id, action: 'account.block.removed', targetId: blockMatch[1], result: 'success' }); saveState(state); return json(res, 200, { blocked: false });
      }
      const replyReportMatch = url.pathname.match(/^\/api\/content\/posts\/([^/]+)\/replies\/([^/]+)\/reports$/);
      if (req.method === 'POST' && replyReportMatch) {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        if (!canWrite(user)) return json(res, 403, { error: '账号当前不能举报' });
        if (rateLimited(res, allowRate(state, user.id, 'report', 3, 10 * 60_000))) return;
        const post = state.posts.find(item => item.id === replyReportMatch[1] && !item.deleted); const reply = post?.replies?.find(item => item.id === replyReportMatch[2] && !item.deleted);
        if (!post || !reply) return json(res, 404, { error: '回复不存在' });
        if (state.reports.some(item => item.targetType === 'reply' && item.targetId === reply.id && item.reporterId === user.id && item.status === 'pending')) return json(res, 409, { error: '你已经举报过这条回复' });
        const input = await body(req); const reason = String(input.reason || '').trim();
        if (!REPORT_REASONS.includes(reason)) return json(res, 400, { error: '举报分类无效' });
        const report = { id: crypto.randomUUID(), postId: post.id, targetType: 'reply', targetId: reply.id, reporterId: user.id, reason, severity: HIGH_RISK_REPORTS.has(reason) ? 'high' : 'normal', escalationStatus: HIGH_RISK_REPORTS.has(reason) ? 'escalated' : 'standard', evidence: evidenceFor(reply.content), status: 'pending', createdAt: new Date().toISOString() };
        state.reports.push(report); notifyModerators(state, { type: 'report', reportId: report.id, severity: report.severity, message: report.severity === 'high' ? '收到高风险回复举报，需要优先处理' : '收到新的回复举报' }); audit(state, { actorId: user.id, action: 'report.created', targetId: report.id, targetType: 'reply', result: 'success', reason, severity: report.severity }); saveState(state);
        return json(res, 201, { report });
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/content/posts/') && url.pathname.endsWith('/reports')) {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        if (!canWrite(user)) return json(res, 403, { error: '账号当前不能举报' });
        if (rateLimited(res, allowRate(state, user.id, 'report', 3, 10 * 60_000))) return;
        const postId = url.pathname.split('/')[4]; const post = state.posts.find(item => item.id === postId && !item.deleted); if (!post) return json(res, 404, { error: '帖子不存在' });
        if (state.reports.some(item => item.postId === postId && item.reporterId === user.id && item.status === 'pending')) return json(res, 409, { error: '你已经举报过这条帖子' });
        const input = await body(req); const reason = String(input.reason || '').trim();
        if (!REPORT_REASONS.includes(reason)) return json(res, 400, { error: '举报分类无效' });
        const report = { id: crypto.randomUUID(), postId, targetType: 'post', targetId: postId, reporterId: user.id, reason, severity: HIGH_RISK_REPORTS.has(reason) ? 'high' : 'normal', escalationStatus: HIGH_RISK_REPORTS.has(reason) ? 'escalated' : 'standard', evidence: evidenceFor(post.content), status: 'pending', createdAt: new Date().toISOString() };
        state.reports.push(report); notifyModerators(state, { type: 'report', reportId: report.id, severity: report.severity, message: report.severity === 'high' ? '收到高风险帖子举报，需要优先处理' : '收到新的帖子举报' }); audit(state, { actorId: user.id, action: 'report.created', targetId: report.id, targetType: 'post', result: 'success', reason, severity: report.severity }); saveState(state);
        return json(res, 201, { report });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/reports') {
        const user = sessionUser(state, req); if (!requireRole(user, 'moderator')) return json(res, 403, { error: '需要 moderator 角色' });
        return json(res, 200, { reports: state.reports.slice().reverse() });
      }
      const reportMatch = url.pathname.match(/^\/api\/admin\/reports\/([^/]+)$/);
      if (req.method === 'PATCH' && reportMatch) {
        const moderator = sessionUser(state, req); if (!requireRole(moderator, 'moderator')) return json(res, 403, { error: '需要 moderator 角色' });
        const report = state.reports.find(item => item.id === reportMatch[1]); if (!report) return json(res, 404, { error: '举报不存在' });
        const input = await body(req); if (!['dismissed', 'actioned'].includes(input.status)) return json(res, 400, { error: 'status 必须是 dismissed 或 actioned' });
        report.status = input.status; report.reviewedAt = new Date().toISOString(); report.reviewerId = moderator.id;
        if (input.status === 'actioned') {
          const post = state.posts.find(item => item.id === report.postId);
          if (report.targetType === 'reply') {
            const reply = post?.replies?.find(item => item.id === report.targetId);
            if (reply) reply.hidden = true;
          } else if (report.targetType === 'message') {
            const message = state.messages.find(item => item.id === report.targetId); if (message) message.hidden = true;
          } else if (post) post.hidden = true;
        }
        if (report.severity === 'high') report.escalationStatus = input.status === 'actioned' ? 'resolved' : 'reviewed';
        notifyUser(state, report.reporterId, { type: 'report.updated', reportId: report.id, message: input.status === 'actioned' ? '你的举报已处理，相关内容已采取措施' : '你的举报已审核，当前未采取隐藏措施' });
        audit(state, { actorId: moderator.id, action: `report.${input.status}`, targetId: report.id, result: 'success' }); saveState(state);
        return json(res, 200, { report });
      }
      if (req.method === 'POST' && url.pathname === '/api/account/appeals') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const input = await body(req); const reason = String(input.reason || '').trim();
        if (reason.length < 5 || reason.length > 500) return json(res, 400, { error: '申诉理由需为 5–500 字' });
        const appeal = { id: crypto.randomUUID(), userId: user.id, reason, status: 'pending', createdAt: new Date().toISOString() };
        state.appeals.push(appeal); audit(state, { actorId: user.id, action: 'account.appeal.created', targetId: appeal.id, result: 'success' });
        saveState(state);
        return json(res, 201, { appeal });
      }
      if (req.method === 'GET' && url.pathname === '/api/account/appeals') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        return json(res, 200, { appeals: state.appeals.filter(item => item.userId === user.id) });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/audit') {
        const user = sessionUser(state, req); if (!requireRole(user, 'moderator')) return json(res, 403, { error: '需要 moderator 角色' });
        return json(res, 200, { events: state.audit.slice(-100).reverse() });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/audit/export') {
        const user = sessionUser(state, req); if (!requireRole(user, 'admin')) return json(res, 403, { error: '需要 admin 角色' });
        audit(state, { actorId: user.id, action: 'audit.exported', targetId: 'audit', result: 'success' }); saveState(state);
        return json(res, 200, { exportedAt: new Date().toISOString(), events: state.audit.slice().reverse() });
      }
      if (req.method === 'GET' && url.pathname === '/api/account/data') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const posts = state.posts.filter(item => item.authorId === user.id).map(item => ({ ...item, replies: (item.replies || []).filter(reply => reply.authorId === user.id) }));
        return json(res, 200, { user: publicUser(user), posts, reports: state.reports.filter(item => item.reporterId === user.id), blocks: state.blocks.filter(item => item.blockerId === user.id), appeals: state.appeals.filter(item => item.userId === user.id) });
      }
      if (req.method === 'DELETE' && url.pathname === '/api/account') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const input = await body(req); if (!verifyPassword(String(input.currentPassword || ''), user.passwordHash)) return json(res, 400, { error: '当前密码错误' });
        const deletedId = `deleted-${user.id}`;
        state.posts.forEach(post => { if (post.authorId === user.id) { post.deleted = true; post.deletedAt = new Date().toISOString(); } post.replies?.forEach(reply => { if (reply.authorId === user.id) { reply.deleted = true; reply.deletedAt = new Date().toISOString(); } }); });
        state.reports.forEach(report => { if (report.reporterId === user.id) report.reporterId = deletedId; });
        state.blocks = state.blocks.filter(item => item.blockerId !== user.id && item.blockedId !== user.id);
        user.status = 'deleted'; user.displayName = '已注销用户'; user.campusNo = deletedId; user.passwordHash = hashPassword(crypto.randomBytes(32).toString('base64url')); user.restrictionReason = '用户主动注销';
        revokeUserSessions(state, user.id); audit(state, { actorId: deletedId, action: 'account.deleted', targetId: user.id, result: 'success' }); saveState(state);
        res.setHeader('set-cookie', 'bbs_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return json(res, 200, { deleted: true });
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/admin/appeals/')) {
        const user = sessionUser(state, req); if (!requireRole(user, 'moderator')) return json(res, 403, { error: '需要 moderator 角色' });
        const id = url.pathname.split('/').pop(); const appeal = state.appeals.find(item => item.id === id); if (!appeal) return json(res, 404, { error: '申诉不存在' });
        const input = await body(req); if (!['approved', 'rejected'].includes(input.decision)) return json(res, 400, { error: 'decision 必须是 approved 或 rejected' });
        appeal.status = input.decision; appeal.reviewedAt = new Date().toISOString(); appeal.reviewerId = user.id;
        audit(state, { actorId: user.id, action: `account.appeal.${input.decision}`, targetId: appeal.id, result: 'success' });
        saveState(state);
        return json(res, 200, { appeal });
      }
      const accountMatch = url.pathname.match(/^\/api\/admin\/accounts\/([^/]+)\/status$/);
      if (req.method === 'PATCH' && accountMatch) {
        const moderator = sessionUser(state, req); if (!requireRole(moderator, 'moderator')) return json(res, 403, { error: '需要 moderator 角色' });
        const target = state.users.find(item => item.id === accountMatch[1]); if (!target) return json(res, 404, { error: '账号不存在' });
        const input = await body(req); if (!['active', 'restricted'].includes(input.status)) return json(res, 400, { error: 'status 必须是 active 或 restricted' });
        target.status = input.status; target.restrictionReason = input.status === 'restricted' ? String(input.reason || '').trim() : null;
        if (target.status === 'restricted') revokeUserSessions(state, target.id);
        audit(state, { actorId: moderator.id, action: `account.status.${input.status}`, targetId: target.id, result: 'success', reason: target.restrictionReason });
        saveState(state);
        return json(res, 200, { user: publicUser(target) });
      }
      return json(res, 404, { error: 'not found' });
    } catch (error) { return json(res, 400, { error: error.message }); }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8787);
  const persistPath = process.env.BBS_STATE_FILE || path.join(__dirname, 'data', 'auth-state.json');
  createServer(loadState(persistPath)).listen(port, '127.0.0.1', () => console.log(`Campus BBS auth service listening on http://127.0.0.1:${port}`));
}

module.exports = { createServer, createState, loadState, saveState, hashPassword, verifyPassword, publicUser, totp };
