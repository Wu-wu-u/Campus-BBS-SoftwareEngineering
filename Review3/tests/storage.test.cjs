// Run: node --test Review3/tests/storage.test.cjs (Node.js 24 or later).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const CampusCulture = require('../../assets/UI原型/culture.js');

// Exercise the actual inline source without rendering the UI or copying its logic.
// A source-boundary change must fail visibly so tests cannot silently load nothing.
const html = readFileSync(join(__dirname, '../../assets/UI原型/index.html'), 'utf8');
const lowerHtml = html.toLowerCase();
const openTag = lowerHtml.indexOf('<script>');
const closeTag = lowerHtml.indexOf('</script>', openTag);
const script = openTag >= 0 && closeTag > openTag
  ? html.slice(openTag + '<script>'.length, closeTag)
  : undefined;
assert.ok(script, 'prototype inline script exists');
const boundary = script.indexOf('      function toastMessage(');
assert.ok(boundary > 0, 'data-layer boundary exists');
const source = script.slice(0, boundary);

test('the complete inline script parses, including UI event handlers', () => {
  assert.doesNotThrow(() => new vm.Script(script));
});

function fixture(initial = {}, behavior = {}) {
  const values = new Map(Object.entries(initial));
  const writes = [];
  const storage = {
    getItem(key) {
      if (behavior.read?.(key)) throw new Error('read denied');
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      writes.push(key);
      if (behavior.write?.(key, value, writes.length)) throw new Error('write denied');
      values.set(key, String(value));
    },
    removeItem(key) { values.delete(key); },
  };
  const context = vm.createContext({ crypto: behavior.crypto, CampusCulture, localStorage: storage,
    document: { querySelector: () => ({ addEventListener() {} }) } });
  vm.runInContext(source, context, { timeout: 1000 });
  return { values, writes, run: (code) => vm.runInContext(code, context, { timeout: 1000 }) };
}

const postsKey = 'campus-bbs-prototype-posts';
const reportsKey = 'campus-bbs-prototype-reports';
const pointsKey = 'campus-bbs-prototype-points';

test('D-001: legal JSON containing a null record restores valid independent samples', () => {
  const f = fixture({ [postsKey]: '[null]' });
  assert.equal(f.run('posts.length'), 18);
  assert.equal(f.run('posts.every(isValidPost)'), true);
  assert.equal(f.run('posts[0] !== seed[0] && posts[0].replies[0] !== seed[0].replies[0]'), true);
});

test('an intentionally empty list remains empty', () => {
  assert.equal(fixture({ [postsKey]: '[]' }).run('posts.length'), 0);
});

test('invalid JSON and blocked reads recover to usable samples', () => {
  assert.equal(fixture({ [postsKey]: '{' }).run('posts.every(isValidPost)'), true);
  assert.equal(fixture({}, { read: () => true }).run('posts.length'), 18);
});

test('invalid nested replies, board names, and timestamps are rejected', () => {
  const f = fixture();
  for (const code of [
    'isValidPost({...seed[0], replies:[null]})',
    'isValidPost({...seed[0], board:"unknown"})',
    'isValidPost({...seed[0], createdAt:Infinity})',
    'isValidReply({author:"a",body:"b",quote:"x".repeat(301)})',
  ]) assert.equal(f.run(code), false, code);
});

test('text boundaries accept the limit and reject one extra character', () => {
  const f = fixture();
  assert.equal(f.run('isValidPost({...seed[0], title:"x".repeat(80),body:"x".repeat(3000)})'), true);
  assert.equal(f.run('isValidPost({...seed[0], title:"x".repeat(81)})'), false);
  assert.equal(f.run('isValidReply({author:"a",body:"x".repeat(1001)})'), false);
});

test('oversized raw storage recovers before parsing', () => {
  assert.equal(fixture({ [postsKey]: ' '.repeat(2_000_001) }).run('posts.length'), 18);
});

test('count and serialization size checks perform zero writes on failure', () => {
  const f = fixture();
  assert.equal(f.run('save(keys.posts, Array(501).fill(seed[0]))'), false);
  assert.equal(f.run('save(keys.posts, ["x".repeat(2_000_001)])'), false);
  assert.equal(f.writes.length, 0);
});

test('moderation preflight rejects either oversized list without partial writes', () => {
  const f = fixture();
  assert.equal(f.run('saveModerationState(posts, Array(1001).fill({})).ok'), false);
  assert.equal(f.writes.length, 0);
});

test('successful moderation persists both values', () => {
  const f = fixture();
  assert.equal(f.run('saveModerationState(copySeedPosts(), []).ok'), true);
  assert.equal(JSON.parse(f.values.get(postsKey)).length, 18);
  assert.deepEqual(JSON.parse(f.values.get(reportsKey)), []);
});

test('failed moderation removes newly created keys when neither existed before', () => {
  const f = fixture({}, { write: (key, value, n) => n === 2 });
  f.run('globalThis.result = saveModerationState(copySeedPosts(), [])');
  assert.equal(f.run('result.ok'), false);
  assert.equal(f.run('result.rollbackVerified'), true);
  assert.equal(f.values.has(postsKey), false);
  assert.equal(f.values.has(reportsKey), false);
});

test('a second-key failure restores both original stored values', () => {
  const initial = { [postsKey]: '[]', [reportsKey]: '[]' };
  const f = fixture(initial, { write: (key, value, n) => n === 2 });
  f.run('globalThis.result = saveModerationState(copySeedPosts(), [])');
  assert.equal(f.run('result.ok'), false);
  assert.equal(f.run('result.rollbackVerified'), true);
  assert.equal(f.values.get(postsKey), initial[postsKey]);
  assert.equal(f.values.get(reportsKey), initial[reportsKey]);
});

test('rollback denial is reported as uncertain rather than successful recovery', () => {
  const f = fixture({ [postsKey]: '[]', [reportsKey]: '[]' }, { write: (key, value, n) => n >= 2 });
  f.run('globalThis.result = saveModerationState(copySeedPosts(), [])');
  assert.equal(f.run('result.ok'), false);
  assert.equal(f.run('result.rollbackVerified'), false);
});

test('text escaping preserves input as text, including quotes and ampersands', () => {
  const f = fixture();
  assert.equal(f.run('safe(`<&>"\'`)'), '&lt;&amp;&gt;&quot;&#39;');
});

test('anonymous migration repairs collisions and remains stable on a second pass', () => {
  const f = fixture();
  f.run('posts[1].anonymousNumber=12345; posts[1].replies[0].anonymousNumber=12345; migrateAnonymousNumbers()');
  assert.equal(f.run('posts[1].anonymousNumber !== posts[1].replies[0].anonymousNumber'), true);
  assert.equal(f.run('validAnonymousNumber(posts[1].replies[0].anonymousNumber)'), true);
  const before = f.values.get(postsKey);
  f.run('migrateAnonymousNumbers()');
  assert.equal(f.values.get(postsKey), before);
  assert.equal(f.writes.length, 1);
});

test('unavailable, throwing, and repeating random sources still produce distinct display labels', () => {
  for (const crypto of [undefined, { getRandomValues() { throw new Error('unavailable'); } },
    { getRandomValues(values) { values[0] = 0; return values; } }]) {
    const f = fixture({}, { crypto });
    assert.equal(f.run('new Set(Array.from({length:100}, newAnonymousNumber)).size'), 100);
    assert.equal(f.run('[...usedAnonymousNumbers].every(validAnonymousNumber)'), true);
  }
});

test('expanded samples cover all nine boards and meet the record contract', () => {
  const f = fixture();
  assert.equal(f.run('posts.length'), 18);
  assert.equal(f.run('validBoards.every(board => posts.filter(p => p.board === board).length === 2)'), true);
  assert.equal(f.run('posts.every(isValidPost)'), true);
});

test('duplicate stored post ids fall back before ambiguous DOM actions can render', () => {
  const f = fixture();
  const post = JSON.parse(f.run('JSON.stringify(seed[0])'));
  const duplicate = fixture({ [postsKey]: JSON.stringify([post, post]) });
  assert.equal(duplicate.run('posts.length'), 18);
  assert.equal(duplicate.run('new Set(posts.map(p => p.id)).size'), 18);
});

test('empty and oversized record identifiers are rejected', () => {
  const f = fixture();
  assert.equal(f.run('isValidPost({...seed[0], id:""})'), false);
  assert.equal(f.run('isValidReport({id:"",postId:"p1",reason:"test",status:"pending"})'), false);
  assert.equal(f.run('isValidReport({id:"x".repeat(101),postId:"p1",reason:"test",status:"pending"})'), false);
});

test('duplicate report ids recover to an empty report queue', () => {
  const record = { id:'r1', postId:'p1', reason:'test', status:'pending' };
  assert.equal(fixture({ [reportsKey]: JSON.stringify([record, record]) }).run('reports.length'), 0);
});

test('one demo account shares its anonymous number within a day and separates days', () => {
  const f = fixture();
  f.run('posts=[]; usedAnonymousNumbers.clear(); globalThis.day="2026-12-17"');
  f.run('globalThis.first=anonymousNumberFor("student-a",day); posts.push({...seed[0],accountId:"student-a",anonymous:true,anonymousDay:day,anonymousNumber:first})');
  assert.equal(f.run('anonymousNumberFor("student-a",day)'), f.run('first'));
  assert.notEqual(f.run('anonymousNumberFor("student-b",day)'), f.run('first'));
  assert.notEqual(f.run('anonymousNumberFor("student-a","2026-12-18")'), f.run('first'));
});

test('a failed second write restores post and point state together', () => {
  const f = fixture({ [postsKey]: '[]' }, { write: (key) => key === pointsKey });
  f.run('globalThis.coupled = saveContentAndPoints(copySeedPosts(), initialPoints())');
  assert.equal(f.run('coupled.ok'), false);
  assert.equal(f.run('coupled.rollbackVerified'), true);
  assert.equal(f.values.get(postsKey), '[]');
  assert.equal(f.values.has(pointsKey), false);
});
