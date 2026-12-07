import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import test from 'node:test'
import { migrate } from '../db/migrate.js'
import { createApp } from '../server/app.js'
import { hashPassword } from '../server/accounts.js'
import { database, one } from '../server/database.js'

test('校园 BBS PostgreSQL integration', async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to a PostgreSQL test database')
  const schema = 'bbs_test_' + randomUUID().replaceAll('-', '')
  const owner = database(process.env.TEST_DATABASE_URL)
  const url = new URL(process.env.TEST_DATABASE_URL)
  url.searchParams.set('options', '-c search_path=' + schema)
  await owner.query('CREATE SCHEMA ' + schema)
  const db = database(url.href)
  let server
  t.after(async () => {
    if (server) {
      server.closeAllConnections()
      await new Promise(resolve => server.close(resolve))
    }
    await db.end()
    await owner.query('DROP SCHEMA ' + schema + ' CASCADE')
    await owner.end()
  })
  await migrate(db)
  await migrate(db)
  const origin = 'http://localhost:3000'
  const app = await createApp(db, { origin, log: { error() {}, warn() {} } })
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const root = 'http://127.0.0.1:' + server.address().port + '/api'
  const credential = username => ({ username, password: 'Campus123456' })
  const key = () => randomUUID()
  const content = (title, requestKey = key(), anonymous = false) =>
    ({ boardId: '1', title, body: '论坛测试正文', anonymous, requestKey })

  function browser() {
    const cookies = new Map()
    let csrf
    return {
      cookies,
      async request(path, { method = 'GET', body, expected = 200, headers = {}, updateCookies = true } = {}) {
        const response = await fetch(root + path, {
          method,
          headers: { Cookie: [...cookies].map(([name, value]) => name + '=' + value).join('; '),
            ...(method !== 'GET' && { Origin: origin, 'X-CSRF-Token': csrf || '' }),
            ...(body !== undefined && { 'Content-Type': 'application/json' }), ...headers },
          body: body === undefined ? undefined : JSON.stringify(body)
        })
        const data = await response.json()
        assert.equal(response.status, expected, JSON.stringify(data))
        if (updateCookies) {
          for (const cookie of response.headers.getSetCookie()) {
            const [name, value] = cookie.split(';')[0].split('=')
            if (value) cookies.set(name, value)
            else cookies.delete(name)
          }
          if (data.csrfToken) csrf = data.csrfToken
        }
        if (expected >= 400) assert.ok(data.code && data.message && data.requestId)
        return { data, response }
      },
      async post(path, body, expected) {
        return (await this.request(path, { method: 'POST', body, expected })).data
      },
      async get(path, expected) {
        return (await this.request(path, { expected })).data
      },
      async remove(path, expected) {
        return (await this.request(path, { method: 'DELETE', expected })).data
      }
    }
  }

  const guest = browser()
  const alice = browser()
  const bob = browser()
  const admin = browser()
  let aliceId
  let bobId
  let anonymous
  let other
  let original
  let reply
  let quote

  await t.test('UC01–02 registration, login, logout and expiry', async () => {
    for (const client of [guest, alice, bob, admin]) await client.get('/session')
    const bypass = await guest.request('/register', {
      method: 'POST', body: credential('visitor'), expected: 403, headers: { Origin: 'https://elsewhere.test' }
    })
    assert.equal(bypass.data.code, 'CSRF')
    assert.equal((await guest.post('/register', { ...credential('visitor'), role: 'ADMIN' }, 400)).code, 'UNEXPECTED_FIELD')
    assert.equal((await guest.post('/register', credential('a!'), 400)).code, 'INVALID_INPUT')
    const aliceAccount = await alice.post('/register', credential('Alice'), 201)
    const bobAccount = await bob.post('/register', credential('Bob'), 201)
    aliceId = aliceAccount.id
    bobId = bobAccount.id
    assert.equal((await bob.post('/register', credential('ALICE'), 409)).code, 'USERNAME_TAKEN')
    assert.equal(aliceAccount.role, 'USER')
    await db.query("INSERT INTO users (username, password_hash, role) VALUES ('moderator', $1, 'ADMIN')",
      [await hashPassword(credential('moderator').password)])
    const aliceLogin = await alice.request('/login', { method: 'POST', body: credential('alice') })
    assert.match(aliceLogin.response.headers.getSetCookie().join(' '), /HttpOnly.*SameSite=Lax/)
    assert.equal(aliceLogin.data.user.id, aliceId)
    await bob.post('/login', credential('BOB'))
    const oldToken = bob.cookies.get('bbs-session')
    await bob.post('/login', credential('bob'))
    assert.notEqual(bob.cookies.get('bbs-session'), oldToken)
    const stale = browser()
    stale.cookies.set('bbs-session', oldToken)
    assert.equal((await stale.get('/session')).user, null)
    await admin.post('/login', credential('moderator'))
    const temp = browser()
    await temp.get('/session')
    await temp.post('/login', credential('Bob'))
    await db.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE token_digest = encode(sha256($1::bytea), 'hex')",
      [temp.cookies.get('bbs-session')])
    assert.equal((await temp.get('/session')).user, null)
    await temp.post('/login', credential('Bob'))
    const revoked = temp.cookies.get('bbs-session')
    await temp.post('/logout')
    stale.cookies.set('bbs-session', revoked)
    assert.equal((await stale.get('/session')).user, null)
    const stored = await one(db, 'SELECT password_hash FROM users WHERE id = $1', [aliceId])
    assert.match(stored.password_hash, /^\$argon2id\$/)
  })

  await t.test('UC03–04 and UC07: concurrent publication, pagination and anonymous DTOs', async () => {
    const boards = await guest.get('/boards')
    assert.equal(boards.items.length, 3)
    assert.equal((await guest.post('/posts', content('访客发布'), 401)).code, 'LOGIN_REQUIRED')
    original = content('匿名问题', key(), true)
    // Verify the actual mix of response statuses for the same key.
    const calls = await Promise.all(Array.from({ length: 20 }, async () => {
      const response = await fetch(root + '/posts', {
        method: 'POST', headers: {
          Cookie: [...alice.cookies].map(([name, value]) => name + '=' + value).join('; '), Origin: origin,
          'Content-Type': 'application/json', 'X-CSRF-Token': alice.cookies.get('bbs-csrf')
        }, body: JSON.stringify(original)
      })
      return { status: response.status, data: await response.json() }
    }))
    assert.equal(calls.filter(call => call.status === 201).length, 1, JSON.stringify(calls))
    assert.equal(calls.filter(call => call.status === 200).length, 19)
    anonymous = calls[0].data.id
    assert.ok(calls.every(call => call.data.id === anonymous))
    assert.deepEqual(await one(db, `SELECT (SELECT count(*)::int FROM point_entries WHERE user_id = $1) AS entries,
      (SELECT count(*)::int FROM operation_receipts WHERE user_id = $1) AS receipts`, [aliceId]),
    { entries: 1, receipts: 1 })
    assert.equal((await alice.post('/posts', { ...original, anonymous: false }, 409)).code, 'REQUEST_KEY_CONFLICT')
    const posted = await bob.post('/posts', { ...content('正常帖子'), body: '<strong>纯文本</strong>' }, 201)
    other = posted.id
    assert.equal((await guest.get('/posts/' + other)).body, '<strong>纯文本</strong>')
    const onePage = await guest.get('/posts?limit=1')
    assert.equal(onePage.items[0].id, other)
    const twoPage = await guest.get('/posts?limit=1&cursor=' + onePage.nextCursor)
    assert.equal(twoPage.items[0].id, anonymous)
    await guest.get('/posts?boardId=2&cursor=' + onePage.nextCursor, 400)
    await guest.get('/posts?limit=51', 400)
    for (const row of [twoPage.items[0], await guest.get('/posts/' + anonymous),
      (await guest.get('/posts/hot')).items.find(item => item.id === anonymous)]) {
      assert.equal(row.displayAuthor, '匿名同学')
      assert.ok(!JSON.stringify(row).includes('Alice'))
      assert.ok(!('authorId' in row))
    }
    assert.equal((await alice.get('/me/posts')).items[0].id, anonymous)
    assert.ok(!(await bob.get('/me/posts')).items.some(item => item.id === anonymous))
    assert.equal((await bob.remove('/posts/' + anonymous, 403)).code, 'FORBIDDEN')
    assert.equal((await guest.get('/me/points', 401)).code, 'LOGIN_REQUIRED')
  })

  await t.test('UC05–06: concurrent floors, cross-post quotes and quote tombstone', async () => {
    const path = '/posts/' + anonymous + '/replies'
    const results = await Promise.all([
      alice.post(path, { body: '同学一回复', requestKey: key() }, 201),
      bob.post(path, { body: '需要删除的原回复', requestKey: key() }, 201)
    ])
    assert.deepEqual(results.map(row => row.floor).sort(), [1, 2])
    reply = results[1]
    const payload = { body: '引用讨论', quoteReplyId: reply.id, requestKey: key() }
    quote = await alice.post(path, payload, 201)
    assert.deepEqual(await alice.post(path, payload, 200), quote)
    assert.equal((await guest.get(path + '?cursor=' + quote.cursor)).items[0].id, quote.id)
    assert.equal((await guest.get(path)).items.at(-1).quote.body, '需要删除的原回复')
    assert.equal((await alice.post('/posts/' + other + '/replies', { ...payload, requestKey: key() }, 409)).code,
      'QUOTE_UNAVAILABLE')
    await Promise.all(Array.from({ length: 6 }, () => bob.remove('/replies/' + reply.id)))
    assert.deepEqual((await guest.get(path)).items.at(-1).quote, { status: 'DELETED' })
    assert.equal((await alice.post(path, { ...payload, requestKey: key() }, 409)).code, 'QUOTE_UNAVAILABLE')
    assert.equal((await bob.get('/me/points')).balance, '2')
  })

  await t.test('UC09–10: hot ordering, time window and private consistent points', async () => {
    const outside = await bob.post('/posts', content('超出热门时间窗'), 201)
    const sameTime = await bob.post('/posts', content('时间相同'), 201)
    await db.query(`UPDATE posts SET created_at = (SELECT created_at FROM posts WHERE id = $2)
      WHERE id = $1`, [sameTime.id, other])
    await db.query("UPDATE posts SET created_at = now() - interval '168 hours 1 second' WHERE id = $1", [outside.id])
    const hot = await guest.get('/posts/hot')
    assert.deepEqual(hot.items.map(row => [row.id, row.replyCount]), [[anonymous, 2], [sameTime.id, 0], [other, 0]])
    const points = await alice.get('/me/points?limit=1')
    assert.equal(points.balance, '4')
    assert.equal(points.entries[0].source, 'REPLY')
    assert.equal((await bob.get('/me/points?cursor=' + points.nextCursor, 400)).code, 'INVALID_INPUT')
  })

  await t.test('UC11–12: admin access, audited trace, ban and existing receipts', async () => {
    const reason = { reason: '验收测试' }
    assert.equal((await bob.post('/admin/posts/' + anonymous + '/trace', reason, 403)).code, 'FORBIDDEN')
    const trace = await admin.request('/admin/posts/' + anonymous + '/trace', { method: 'POST', body: reason })
    assert.equal(trace.response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(trace.data, { id: aliceId, username: 'Alice' })
    const user = await admin.get('/admin/users?username=ALICE')
    assert.equal(user.id, aliceId)
    await admin.post('/admin/posts/' + other + '/trace', reason, 404)
    const moderator = (await admin.get('/session')).user.id
    await admin.post('/admin/users/' + moderator + '/ban', { ...reason, banned: true }, 403)
    assert.equal((await admin.post('/admin/users/' + aliceId + '/ban', { ...reason, banned: true })).status, 'BANNED')
    await admin.post('/admin/users/' + aliceId + '/ban', { ...reason, banned: true })
    assert.equal((await alice.post('/posts', content('封禁账号尝试发布'), 403)).code, 'BANNED')
    assert.equal((await alice.post('/posts', original)).id, anonymous)
    assert.equal((await alice.get('/session')).user.status, 'BANNED')
    assert.equal((await admin.post('/admin/users/' + aliceId + '/ban', { ...reason, banned: false })).status, 'ACTIVE')
    assert.deepEqual((await admin.get('/admin/audits')).items.map(row => row.action), ['UNBAN', 'BAN', 'TRACE_AUTHOR'])
  })

  await t.test('UC08: deletion and reversal once, invisible descendants, receipt replay', async () => {
    const reason = { reason: '管理删除测试' }
    await Promise.all(Array.from({ length: 6 }, () => admin.post('/admin/posts/' + anonymous + '/delete', reason)))
    await guest.get('/posts/' + anonymous, 404)
    await guest.get('/posts/' + anonymous + '/replies', 404)
    assert.equal((await alice.remove('/replies/' + quote.id, 409)).code, 'CONTENT_CHANGED')
    assert.equal((await alice.post('/posts', original)).status, 'DELETED')
    await admin.post('/admin/posts/' + anonymous + '/trace', reason, 404)
    assert.deepEqual((await alice.get('/me/points')).entries.map(row => row.delta), [-2, 1, 1, 2])
    assert.equal((await alice.get('/me/points')).balance, '2')
    assert.equal((await admin.get('/admin/audits')).items.filter(row => row.action === 'DELETE_POST').length, 1)
    assert.equal((await alice.get('/me/posts')).items[0].status, 'DELETED')
  })

  await t.test('failed writes roll back content, floor, points and audit-dependent disclosure', async () => {
    const sample = content('回滚测试', key(), true)
    const before = await alice.get('/me/points')
    await db.query(`CREATE FUNCTION fail_write() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'test-only write failure'; END; $$`)
    await db.query('CREATE TRIGGER fail_points BEFORE INSERT ON point_entries FOR EACH ROW EXECUTE FUNCTION fail_write()')
    await alice.post('/posts', sample, 500)
    await bob.post('/posts/' + other + '/replies', { body: '楼层回滚', requestKey: key() }, 500)
    assert.equal((await one(db, 'SELECT count(*) AS count FROM posts WHERE title = $1', [sample.title])).count, '0')
    assert.equal((await one(db, 'SELECT next_floor FROM posts WHERE id = $1', [other])).next_floor, 1)
    assert.deepEqual(await alice.get('/me/points'), before)
    await db.query('DROP TRIGGER fail_points ON point_entries')
    const post = await alice.post('/posts', sample, 201)
    await db.query('CREATE TRIGGER fail_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION fail_write()')
    const error = await admin.post('/admin/posts/' + post.id + '/trace', { reason: '追溯故障' }, 500)
    assert.ok(!JSON.stringify(error).includes('Alice'))
    await admin.post('/admin/posts/' + post.id + '/delete', { reason: '删除故障' }, 500)
    await admin.post('/admin/users/' + bobId + '/ban', { reason: '封禁故障', banned: true }, 500)
    assert.equal((await bob.get('/session')).user.status, 'ACTIVE')
    assert.equal((await alice.get('/me/points')).balance, '4')
    assert.equal((await guest.get('/posts/' + post.id)).title, sample.title)
    await db.query('DROP TRIGGER fail_audit ON audit_logs')
    await assert.rejects(db.query('UPDATE audit_logs SET reason = reason'), /append-only/)
    const badBalances = await one(db, `SELECT count(*) AS count FROM users u
      WHERE u.balance <> coalesce((SELECT sum(delta) FROM point_entries p WHERE p.user_id = u.id), 0)`)
    assert.equal(badBalances.count, '0')
  })

  await t.test('login failures are uniformly reported and rate limited', async () => {
    const first = await guest.post('/login', { ...credential('UnknownUser'), password: 'Mismatch' }, 401)
    const second = await guest.post('/login', { ...credential('Alice'), password: 'Mismatch' }, 401)
    assert.equal(first.code, second.code)
    assert.equal(first.message, second.message)
    for (let i = 0; i < 8; i++) {
      await guest.post('/login', { ...credential('UnknownUser'), password: 'Mismatch' }, 401)
    }
    assert.equal((await guest.post('/login', credential('Alice'), 429)).code, 'RATE_LIMITED')
  })
})
