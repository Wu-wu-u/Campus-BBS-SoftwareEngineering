const { test } = require('node:test');
const assert = require('node:assert/strict');
const culture = require('../../assets/UI原型/culture.js');

const now = Date.UTC(2026, 11, 17);
const pollInput = { id:'poll-1', postId:'post-1', question:'  先看哪部电影？  ',
  options:[' A 片 ', 'B 片'], closesAt:now + 86400000 };

test('poll creation normalizes labels and rejects duplicates and deadlines', () => {
  assert.equal(culture.createPoll(null, now).reason, 'invalid-poll');
  const result = culture.createPoll(pollInput, now);
  assert.equal(result.ok, true);
  assert.equal(result.value.question, '先看哪部电影？');
  assert.deepEqual(result.value.options.map((item) => item.name), ['A 片', 'B 片']);
  assert.equal(culture.createPoll({...pollInput, options:['A 片','a 片']}, now).reason,
    'invalid-options');
  assert.equal(culture.createPoll({...pollInput, closesAt:now}, now).reason,
    'invalid-deadline');
  assert.equal(culture.createPoll({...pollInput, options:['A 片']}, now).reason,
    'invalid-options');
  assert.equal(culture.createPoll(pollInput, Number.NaN).reason, 'invalid-time');
});

test('one account holds one poll vote and can change it before closing', () => {
  const first = culture.createPoll(pollInput, now).value;
  const cast = culture.castVote(first, 'student-a', 'o1', now).value;
  assert.deepEqual(first.votes, {});
  assert.equal(culture.castVote(cast, 'student-a', 'o1', now).reason, 'already-voted');
  const changed = culture.castVote(cast, 'student-a', 'o2', now).value;
  assert.deepEqual(culture.pollResults(changed).value, {counts:{o1:0,o2:1},total:1});
  assert.equal(culture.castVote(changed, 'student-b', 'o1', now + 86400000).reason, 'closed');
  assert.equal(culture.castVote(changed, 'student-b', 'o9', now).reason, 'invalid-option');
  assert.equal(culture.castVote(changed, 'student-b', 'o1', Number.NaN).reason,
    'invalid-time');
});

test('likes and dislikes are mutually exclusive and second click cancels', () => {
  const empty = {};
  const liked = culture.toggleReaction(empty, 'student-a', 'up').value;
  assert.deepEqual(empty, {});
  assert.deepEqual(culture.reactionCounts(liked).value, {up:1,down:0});
  const disliked = culture.toggleReaction(liked, 'student-a', 'down').value;
  assert.deepEqual(culture.reactionCounts(disliked).value, {up:0,down:1});
  assert.deepEqual(culture.toggleReaction(disliked, 'student-a', 'down').value, {});
  assert.equal(culture.toggleReaction(empty, 'student-a', 'sideways').reason,
    'invalid-direction');
});

test('point gift produces balanced debit and credit, with one receipt', () => {
  const initial = culture.createPointState({'student-a':10,'student-b':2}).value;
  const result = culture.giftPoints(initial,
    {from:'student-a',to:'student-b',amount:3,requestId:'gift-1',at:now});
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.balances, {'student-a':7,'student-b':5});
  assert.equal(result.value.ledger.length, 2);
  assert.equal(result.value.ledger.reduce((sum, item) => sum + item.delta, 0), 0);
  assert.deepEqual(initial.balances, {'student-a':10,'student-b':2});
  assert.equal(culture.giftPoints(result.value,
    {from:'student-a',to:'student-b',amount:3,requestId:'gift-1',at:now}).reason,
  'duplicate-request');
});

test('point gifts reject self transfer, overspend, invalid amount and unknown account', () => {
  const state = culture.createPointState({'student-a':3,'student-b':0}).value;
  const transfer = (from,to,amount,id) => culture.giftPoints(state,
    {from,to,amount,requestId:id,at:now});
  assert.equal(transfer('student-a','student-a',1,'g1').reason, 'self-gift');
  assert.equal(transfer('student-a','student-b',4,'g2').reason, 'insufficient-balance');
  assert.equal(transfer('student-a','student-b',0,'g3').reason, 'invalid-amount');
  assert.equal(transfer('student-a','student-c',1,'g4').reason, 'invalid-account');
  assert.deepEqual(state.balances, {'student-a':3,'student-b':0});
  assert.equal(culture.giftPoints(state, null).reason, 'invalid-request');
});

test('fixed awards use the approved reasons and cannot repeat a content reward', () => {
  const reasons = { post:2, reply:1, 'tutorial-accepted':3,
    'item-help-confirmed':2, 'event-contribution':1 };
  let state = culture.createPointState({'student-a':0}).value;
  for (const [reason, amount] of Object.entries(reasons)) {
    const refId = `ref-${reason}`;
    const result = culture.awardPoints(state,
      {accountId:'student-a',reason,refId,requestId:`award-${reason}`,at:now});
    assert.equal(result.ok, true);
    assert.equal(result.value.balances['student-a'] - state.balances['student-a'], amount);
    state = result.value;
    assert.equal(culture.awardPoints(state,
      {accountId:'student-a',reason,refId,requestId:`retry-${reason}`,at:now}).reason,
    'already-awarded');
  }
  assert.equal(state.ledger.length, 5);
  assert.equal(state.balances['student-a'], 9);
  assert.equal(culture.awardPoints(state,
    {accountId:'student-a',reason:'custom',refId:'ref-x',requestId:'custom',at:now}).reason,
  'invalid-reason');
});

test('public goal progress has no supporter details and support preserves total value', () => {
  const first = culture.createPointState({'student-a':10,'student-b':4},
    ['library-access','campus-cleanup']).value;
  const result = culture.supportGoal(first,
    {accountId:'student-a',goalId:'library-access',amount:3,requestId:'support-1',at:now});
  assert.equal(result.ok, true);
  assert.equal(result.value.balances['student-a'], 7);
  assert.equal(result.value.goals['library-access'], 3);
  assert.equal(first.balances['student-a'], 10);
  const beforeTotal = Object.values(first.balances).reduce((a,b) => a+b,0);
  const afterTotal = Object.values(result.value.balances).reduce((a,b) => a+b,0) +
    Object.values(result.value.goals).reduce((a,b) => a+b,0);
  assert.equal(afterTotal, beforeTotal);
  assert.deepEqual(culture.goalProgress(result.value,'library-access').value,
    {goalId:'library-access',total:3});
  assert.equal(culture.supportGoal(result.value,
    {accountId:'student-a',goalId:'library-access',amount:3,
      requestId:'support-1',at:now}).reason, 'duplicate-request');
});

test('goal support enforces balance, amount and known public goals', () => {
  const state = culture.createPointState({'student-a':2},['library-access']).value;
  const attempt = (goalId,amount,id) => culture.supportGoal(state,
    {accountId:'student-a',goalId,amount,requestId:id,at:now});
  assert.equal(attempt('library-access',3,'s1').reason, 'insufficient-balance');
  assert.equal(attempt('library-access',21,'s2').reason, 'invalid-amount');
  assert.equal(attempt('unknown-goal',1,'s3').reason, 'invalid-goal');
  assert.deepEqual(state.goals, {'library-access':0});
});
