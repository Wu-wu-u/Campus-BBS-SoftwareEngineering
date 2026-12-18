const test = require('node:test');
const assert = require('node:assert/strict');
const { trustedOrigin } = require('../server/postgres-auth-service.cjs');

test('PostgreSQL 服务只接受同源变更请求', () => {
  assert.equal(trustedOrigin({ method: 'POST', headers: { origin: 'http://127.0.0.1:8788', host: '127.0.0.1:8788' } }), true);
  assert.equal(trustedOrigin({ method: 'POST', headers: { origin: 'https://evil.example', host: '127.0.0.1:8788' } }), false);
  assert.equal(trustedOrigin({ method: 'GET', headers: { origin: 'https://evil.example', host: '127.0.0.1:8788' } }), true);
});

test('PostgreSQL 服务保留密码修改接口和旧会话撤销路径', () => {
  const fs = require('node:fs'); const source = fs.readFileSync(require('node:path').join(__dirname, '../server/postgres-auth-service.cjs'), 'utf8');
  assert.match(source, /url\.pathname === '\/api\/auth\/password'/);
  assert.match(source, /repo\.updatePassword\(session\.user_id/);
  assert.match(source, /repo\.revokeSessions\(session\.user_id\)/);
});

test('PostgreSQL 服务提供会话查看和撤销其他会话入口', () => {
  const fs = require('node:fs'); const source = fs.readFileSync(require('node:path').join(__dirname, '../server/postgres-auth-service.cjs'), 'utf8');
  assert.match(source, /url\.pathname === '\/api\/account\/sessions'/);
  assert.match(source, /url\.pathname === '\/api\/account\/sessions\/revoke-others'/);
  assert.match(source, /repo\.revokeOtherSessions\(session\.user_id, session\.id\)/);
});

test('PostgreSQL 服务提供私信举报入口', () => {
  const fs = require('node:fs'); const source = fs.readFileSync(require('node:path').join(__dirname, '../server/postgres-auth-service.cjs'), 'utf8');
  assert.match(source, /messageReportMatch/);
  assert.match(source, /targetType: 'message'/);
});
