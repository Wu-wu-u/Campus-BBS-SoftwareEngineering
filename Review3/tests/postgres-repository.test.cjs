const test = require('node:test');
const assert = require('node:assert/strict');
const { createPostgresRepository } = require('../server/postgres-repository.cjs');

function fakePool({ identity = true, failInsert = false } = {}) {
  const calls = []; const client = {
    async query(sql) { calls.push(sql); if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] }; if (sql.includes('campus_identity_registry')) return { rows: identity ? [{ campus_no: '20260001', display_name: '林同学', department: '计算机学院', identity_type: 'undergraduate', account_status: 'enrolled', external_subject: 'demo-sub' }] : [] }; if (failInsert && sql.includes('INSERT INTO users')) throw new Error('duplicate username'); if (sql.includes('INSERT INTO users')) return { rows: [{ id: 'user-1', username: 'lin_demo' }] }; if (sql.includes('SELECT id FROM roles')) return { rows: [{ id: 1 }] }; return { rows: [] }; },
    release() {},
  };
  return { calls, async query(sql) { calls.push(sql); return sql.includes('campus_identity_registry') ? { rows: identity ? [{ campus_no: '20260001' }] : [] } : { rows: [] }; }, async connect() { return client; } };
}

test('repository verifies campus identity before registration transaction', async () => {
  const pool = fakePool(); const repo = createPostgresRepository(pool);
  const user = await repo.registerFromIdentity({ campusNo: '20260001', name: '林同学', department: '计算机学院', identityType: 'undergraduate' }, { username: 'lin_demo', passwordHash: 'scrypt$demo' });
  assert.equal(user.username, 'lin_demo'); assert.ok(pool.calls.includes('BEGIN')); assert.ok(pool.calls.includes('COMMIT'));
});

test('repository rolls back when registration insert fails', async () => {
  const pool = fakePool({ failInsert: true }); const repo = createPostgresRepository(pool);
  await assert.rejects(() => repo.registerFromIdentity({ campusNo: '20260001', name: '林同学', department: '计算机学院', identityType: 'undergraduate' }, { username: 'lin_demo', passwordHash: 'scrypt$demo' }));
  assert.ok(pool.calls.includes('ROLLBACK')); assert.equal(pool.calls.includes('COMMIT'), false);
});

test('repository rejects an unverified campus identity', async () => {
  const pool = fakePool({ identity: false }); const repo = createPostgresRepository(pool);
  await assert.rejects(() => repo.registerFromIdentity({ campusNo: 'not-real', name: '未知', department: '未知', identityType: 'undergraduate' }, { username: 'x_demo', passwordHash: 'scrypt$demo' }), error => error.code === 'IDENTITY_NOT_FOUND');
});

test('repository persists sessions and revokes them by user', async () => {
  const calls = []; const pool = { async query(sql) { calls.push(sql); return { rows: [{ id: 'session-1', user_id: 'user-1' }], rowCount: 1 }; } };
  const repo = createPostgresRepository(pool);
  await repo.createSession({ id: 'session-1', userId: 'user-1', tokenDigest: Buffer.from('digest'), expiresAt: new Date() });
  assert.equal(await repo.revokeSessions('user-1'), 1); assert.ok(calls.some(sql => sql.includes('UPDATE sessions')));
});

test('repository applies atomic login lockout counters and resets them', async () => {
  const calls = []; const pool = { async query(sql) { calls.push(sql); if (sql.includes('record')) return { rows: [] }; if (sql.includes('failed_login_attempts') && sql.includes('RETURNING')) return { rows: [{ failed_login_attempts: 5, locked_until: new Date(Date.now() + 900000) }] }; return { rows: [] }; } };
  const repo = createPostgresRepository(pool);
  const state = await repo.recordLoginFailure('student_a');
  await repo.resetLoginFailures('user-1');
  assert.equal(state.failed_login_attempts, 5);
  assert.ok(calls.some(sql => sql.includes('locked_until') && sql.includes('RETURNING')));
  assert.ok(calls.some(sql => sql.includes('SET failed_login_attempts = 0')));
});

test('repository updates a PostgreSQL password credential', async () => {
  const calls = []; const pool = { async query(sql) { calls.push(sql); return { rows: [] }; } };
  const repo = createPostgresRepository(pool);
  await repo.updatePassword('user-1', 'scrypt$salt$digest');
  assert.ok(calls.some(sql => sql.includes('UPDATE password_credentials') && sql.includes('updated_at')));
});

test('repository lists sessions without exposing token digests and revokes other sessions', async () => {
  const calls = []; const pool = { async query(sql) { calls.push(sql); if (sql.includes('SELECT id, created_at')) return { rows: [{ id: 'session-1' }] }; return { rows: [], rowCount: 2 }; } };
  const repo = createPostgresRepository(pool);
  assert.deepEqual(await repo.listSessions('user-1'), [{ id: 'session-1' }]);
  assert.equal(await repo.revokeOtherSessions('user-1', 'session-1'), 2);
  assert.ok(calls.some(sql => sql.includes('id <> $2')));
  assert.equal(calls.some(sql => sql.includes('token_digest') && sql.includes('SELECT')), false);
});
