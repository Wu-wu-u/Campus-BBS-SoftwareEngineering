const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer, createState } = require('../server/auth-service.cjs');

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
