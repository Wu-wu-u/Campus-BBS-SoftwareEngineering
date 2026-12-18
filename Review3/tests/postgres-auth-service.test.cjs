const test = require('node:test');
const assert = require('node:assert/strict');
const { trustedOrigin } = require('../server/postgres-auth-service.cjs');

test('PostgreSQL 服务只接受同源变更请求', () => {
  assert.equal(trustedOrigin({ method: 'POST', headers: { origin: 'http://127.0.0.1:8788', host: '127.0.0.1:8788' } }), true);
  assert.equal(trustedOrigin({ method: 'POST', headers: { origin: 'https://evil.example', host: '127.0.0.1:8788' } }), false);
  assert.equal(trustedOrigin({ method: 'GET', headers: { origin: 'https://evil.example', host: '127.0.0.1:8788' } }), true);
});
