const http = require('node:http');
const crypto = require('node:crypto');

const ROLES = new Set(['student', 'moderator', 'admin']);
const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60 * 1000;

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

function createState() {
  const now = new Date().toISOString();
  return {
    users: [
      { id: 'student-a', campusNo: 'demo-a', displayName: '同学 A', passwordHash: hashPassword('StudentA!2026'), roles: ['student'], status: 'active', failedAttempts: 0, lockedUntil: null, createdAt: now },
      { id: 'student-b', campusNo: 'demo-b', displayName: '同学 B', passwordHash: hashPassword('StudentB!2026'), roles: ['student'], status: 'active', failedAttempts: 0, lockedUntil: null, createdAt: now },
      { id: 'moderator-demo', campusNo: 'demo-mod', displayName: '版主演示账号', passwordHash: hashPassword('Moderator!2026'), roles: ['student', 'moderator'], status: 'active', failedAttempts: 0, lockedUntil: null, createdAt: now },
    ],
    sessions: new Map(),
    appeals: [],
    audit: [],
  };
}

function audit(state, event) {
  state.audit.push({ id: crypto.randomUUID(), at: new Date().toISOString(), ...event });
}

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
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
  if (!session || session.expiresAt < Date.now()) return null;
  return state.users.find(user => user.id === session.userId) || null;
}

function requireRole(user, role) {
  return Boolean(user && user.roles.includes(role));
}

function publicUser(user) {
  return { id: user.id, displayName: user.displayName, roles: user.roles, status: user.status, lockedUntil: user.lockedUntil };
}

function createServer(state = createState()) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true });
      if (req.method === 'POST' && url.pathname === '/api/auth/login') {
        const input = await body(req);
        const user = state.users.find(item => item.campusNo === input.campusNo);
        if (!user) return json(res, 401, { error: '账号或密码错误' });
        if (user.lockedUntil && user.lockedUntil > Date.now()) return json(res, 423, { error: '登录失败次数过多，账号暂时锁定', lockedUntil: user.lockedUntil });
        if (!verifyPassword(String(input.password || ''), user.passwordHash)) {
          user.failedAttempts += 1;
          if (user.failedAttempts >= LOCK_AFTER) user.lockedUntil = Date.now() + LOCK_MS;
          audit(state, { actorId: user.id, action: 'auth.login.failed', targetId: user.id, result: 'failed', reason: 'invalid-credentials' });
          return json(res, user.lockedUntil ? 423 : 401, { error: user.lockedUntil ? '登录失败次数过多，账号暂时锁定' : '账号或密码错误', lockedUntil: user.lockedUntil });
        }
        if (user.status !== 'active') return json(res, 403, { error: '账号当前不可登录', status: user.status });
        user.failedAttempts = 0; user.lockedUntil = null;
        const token = crypto.randomBytes(32).toString('base64url');
        state.sessions.set(token, { userId: user.id, expiresAt: Date.now() + 8 * 60 * 60 * 1000 });
        audit(state, { actorId: user.id, action: 'auth.login.success', targetId: user.id, result: 'success' });
        res.setHeader('set-cookie', `bbs_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`);
        return json(res, 200, { user: publicUser(user) });
      }
      if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
        const user = sessionUser(state, req); const token = cookie(req, 'bbs_session');
        if (token) state.sessions.delete(token);
        if (user) audit(state, { actorId: user.id, action: 'auth.logout', targetId: user.id, result: 'success' });
        res.setHeader('set-cookie', 'bbs_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
        return json(res, 200, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/api/auth/me') {
        const user = sessionUser(state, req);
        return user ? json(res, 200, { user: publicUser(user) }) : json(res, 401, { error: '未登录' });
      }
      if (req.method === 'POST' && url.pathname === '/api/account/appeals') {
        const user = sessionUser(state, req); if (!user) return json(res, 401, { error: '未登录' });
        const input = await body(req); const reason = String(input.reason || '').trim();
        if (reason.length < 5 || reason.length > 500) return json(res, 400, { error: '申诉理由需为 5–500 字' });
        const appeal = { id: crypto.randomUUID(), userId: user.id, reason, status: 'pending', createdAt: new Date().toISOString() };
        state.appeals.push(appeal); audit(state, { actorId: user.id, action: 'account.appeal.created', targetId: appeal.id, result: 'success' });
        return json(res, 201, { appeal });
      }
      if (req.method === 'GET' && url.pathname === '/api/admin/audit') {
        const user = sessionUser(state, req); if (!requireRole(user, 'moderator')) return json(res, 403, { error: '需要 moderator 角色' });
        return json(res, 200, { events: state.audit.slice(-100).reverse() });
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/admin/appeals/')) {
        const user = sessionUser(state, req); if (!requireRole(user, 'moderator')) return json(res, 403, { error: '需要 moderator 角色' });
        const id = url.pathname.split('/').pop(); const appeal = state.appeals.find(item => item.id === id); if (!appeal) return json(res, 404, { error: '申诉不存在' });
        const input = await body(req); if (!['approved', 'rejected'].includes(input.decision)) return json(res, 400, { error: 'decision 必须是 approved 或 rejected' });
        appeal.status = input.decision; appeal.reviewedAt = new Date().toISOString(); appeal.reviewerId = user.id;
        audit(state, { actorId: user.id, action: `account.appeal.${input.decision}`, targetId: appeal.id, result: 'success' });
        return json(res, 200, { appeal });
      }
      return json(res, 404, { error: 'not found' });
    } catch (error) { return json(res, 400, { error: error.message }); }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8787);
  createServer().listen(port, '127.0.0.1', () => console.log(`Campus BBS auth service listening on http://127.0.0.1:${port}`));
}

module.exports = { createServer, createState, hashPassword, verifyPassword, publicUser };
