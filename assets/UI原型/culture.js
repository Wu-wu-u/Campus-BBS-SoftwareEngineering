/* Forum interaction rules for the local prototype. Storage and authorization belong to the caller. */
(function (root) {
  "use strict";

  const accountPattern = /^[a-z0-9-]{1,40}$/;
  const validAccount = (id) => typeof id === "string" && accountPattern.test(id);
  const fail = (reason) => ({ ok: false, reason });
  const done = (value) => ({ ok: true, value });

  function createPoll(input, now = Date.now()) {
    if (!input || typeof input !== "object") return fail("invalid-poll");
    const { id, postId, question, options, closesAt } = input;
    if (!Number.isFinite(now) || now < 0) return fail("invalid-time");
    if (typeof id !== "string" || !id || id.length > 100 ||
        typeof postId !== "string" || !postId || postId.length > 100)
      return fail("invalid-id");
    const title = typeof question === "string" ? question.trim() : "";
    if (!title || title.length > 120) return fail("invalid-question");
    if (!Array.isArray(options) || options.length < 2 || options.length > 8)
      return fail("invalid-options");
    const names = options.map((item) => typeof item === "string" ? item.trim() : "");
    if (names.some((item) => !item || item.length > 80) ||
        new Set(names.map((item) => item.toLocaleLowerCase())).size !== names.length)
      return fail("invalid-options");
    if (!Number.isFinite(closesAt) || closesAt <= now || closesAt > now + 30 * 86400000)
      return fail("invalid-deadline");
    return done({ id, postId, question: title,
      options: names.map((name, index) => ({ id: `o${index + 1}`, name })),
      closesAt, votes: {} });
  }

  function castVote(poll, accountId, optionId, now = Date.now()) {
    if (!Number.isFinite(now) || now < 0) return fail("invalid-time");
    if (!validAccount(accountId)) return fail("invalid-account");
    if (!poll || !Array.isArray(poll.options) || !poll.votes ||
        typeof poll.votes !== "object" || !Number.isFinite(poll.closesAt))
      return fail("invalid-poll");
    if (now >= poll.closesAt) return fail("closed");
    if (!poll.options.some((option) => option.id === optionId)) return fail("invalid-option");
    if (poll.votes[accountId] === optionId) return fail("already-voted");
    return done({ ...poll, votes: { ...poll.votes, [accountId]: optionId } });
  }

  function pollResults(poll) {
    if (!poll || !Array.isArray(poll.options) || !poll.votes || typeof poll.votes !== "object")
      return fail("invalid-poll");
    const validIds = new Set(poll.options.map((option) => option.id));
    const counts = Object.fromEntries(poll.options.map((option) => [option.id, 0]));
    for (const choice of Object.values(poll.votes)) if (validIds.has(choice)) counts[choice]++;
    return done({ counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) });
  }

  function toggleReaction(reactions, accountId, direction) {
    if (!validAccount(accountId)) return fail("invalid-account");
    if (!reactions || typeof reactions !== "object" || Array.isArray(reactions))
      return fail("invalid-reactions");
    if (direction !== "up" && direction !== "down") return fail("invalid-direction");
    const next = { ...reactions };
    if (next[accountId] === direction) delete next[accountId];
    else next[accountId] = direction;
    return done(next);
  }

  function reactionCounts(reactions) {
    if (!reactions || typeof reactions !== "object" || Array.isArray(reactions))
      return fail("invalid-reactions");
    const values = Object.values(reactions);
    return done({ up: values.filter((value) => value === "up").length,
      down: values.filter((value) => value === "down").length });
  }

  const awardRules = Object.freeze({ post: 2, reply: 1,
    "tutorial-accepted": 3, "item-help-confirmed": 2, "event-contribution": 1 });
  const requestPattern = /^[a-zA-Z0-9-]{1,100}$/;

  function createPointState(balances, goalIds = []) {
    if (!balances || typeof balances !== "object" || Array.isArray(balances))
      return fail("invalid-balances");
    const entries = Object.entries(balances);
    if (entries.some(([id, amount]) => !validAccount(id) ||
        !Number.isSafeInteger(amount) || amount < 0)) return fail("invalid-balances");
    if (!Array.isArray(goalIds) || goalIds.some((id) => !validAccount(id)) ||
        new Set(goalIds).size !== goalIds.length) return fail("invalid-goals");
    return done({ balances: Object.fromEntries(entries), ledger: [], receipts: {},
      goals: Object.fromEntries(goalIds.map((id) => [id, 0])) });
  }

  // One request creates two ledger entries. The caller must persist the returned state atomically.
  function giftPoints(state, request) {
    if (!request || typeof request !== "object") return fail("invalid-request");
    const { from, to, amount, requestId, at = Date.now() } = request;
    if (!state || !state.balances || !Array.isArray(state.ledger) ||
        !state.receipts || typeof state.receipts !== "object") return fail("invalid-state");
    if (!validAccount(from) || !validAccount(to) ||
        !Object.hasOwn(state.balances, from) || !Object.hasOwn(state.balances, to))
      return fail("invalid-account");
    if (from === to) return fail("self-gift");
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100)
      return fail("invalid-amount");
    if (typeof requestId !== "string" || !requestPattern.test(requestId))
      return fail("invalid-request");
    if (!Number.isFinite(at) || at < 0) return fail("invalid-time");
    if (Object.hasOwn(state.receipts, requestId)) return fail("duplicate-request");
    if (!Number.isSafeInteger(state.balances[from]) || !Number.isSafeInteger(state.balances[to]) ||
        state.balances[from] < amount || !Number.isSafeInteger(state.balances[to] + amount))
      return fail("insufficient-balance");
    const balances = { ...state.balances,
      [from]: state.balances[from] - amount, [to]: state.balances[to] + amount };
    const ledger = [...state.ledger,
      { requestId, accountId: from, delta: -amount, peerId: to, at },
      { requestId, accountId: to, delta: amount, peerId: from, at }];
    const receipts = { ...state.receipts, [requestId]: { from, to, amount, at } };
    return done({ ...state, balances, ledger, receipts });
  }

  function awardPoints(state, request) {
    if (!request || typeof request !== "object") return fail("invalid-request");
    const { accountId, reason, refId, requestId, at = Date.now() } = request;
    if (!state || !state.balances || !Array.isArray(state.ledger) ||
        !state.receipts || typeof state.receipts !== "object") return fail("invalid-state");
    if (!validAccount(accountId) || !Object.hasOwn(state.balances, accountId))
      return fail("invalid-account");
    if (!Object.hasOwn(awardRules, reason)) return fail("invalid-reason");
    if (typeof refId !== "string" || !requestPattern.test(refId) ||
        typeof requestId !== "string" || !requestPattern.test(requestId))
      return fail("invalid-request");
    if (!Number.isFinite(at) || at < 0) return fail("invalid-time");
    if (Object.hasOwn(state.receipts, requestId)) return fail("duplicate-request");
    if (state.ledger.some((entry) => entry.kind === "award" &&
        entry.reason === reason && entry.refId === refId)) return fail("already-awarded");
    const amount = awardRules[reason];
    if (!Number.isSafeInteger(state.balances[accountId]) ||
        !Number.isSafeInteger(state.balances[accountId] + amount))
      return fail("invalid-balance");
    return done({ ...state,
      balances: { ...state.balances, [accountId]: state.balances[accountId] + amount },
      ledger: [...state.ledger, { kind: "award", requestId, accountId,
        reason, refId, delta: amount, at }],
      receipts: { ...state.receipts, [requestId]: { kind: "award", accountId, reason, refId, at } } });
  }

  function supportGoal(state, request) {
    if (!request || typeof request !== "object") return fail("invalid-request");
    const { accountId, goalId, amount, requestId, at = Date.now() } = request;
    if (!state || !state.balances || !state.goals || !Array.isArray(state.ledger) ||
        !state.receipts || typeof state.receipts !== "object") return fail("invalid-state");
    if (!validAccount(accountId) || !Object.hasOwn(state.balances, accountId))
      return fail("invalid-account");
    if (!validAccount(goalId) || !Object.hasOwn(state.goals, goalId))
      return fail("invalid-goal");
    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 20)
      return fail("invalid-amount");
    if (typeof requestId !== "string" || !requestPattern.test(requestId))
      return fail("invalid-request");
    if (!Number.isFinite(at) || at < 0) return fail("invalid-time");
    if (Object.hasOwn(state.receipts, requestId)) return fail("duplicate-request");
    if (!Number.isSafeInteger(state.balances[accountId]) ||
        state.balances[accountId] < amount ||
        !Number.isSafeInteger(state.goals[goalId]) ||
        !Number.isSafeInteger(state.goals[goalId] + amount))
      return fail("insufficient-balance");
    return done({ ...state,
      balances: { ...state.balances, [accountId]: state.balances[accountId] - amount },
      goals: { ...state.goals, [goalId]: state.goals[goalId] + amount },
      ledger: [...state.ledger, { kind: "goal-support", requestId,
        accountId, goalId, delta: -amount, at }],
      receipts: { ...state.receipts, [requestId]: { kind: "goal-support", accountId, goalId, amount, at } } });
  }

  // Public view exposes the goal total only; individual support stays in the account's private ledger.
  function goalProgress(state, goalId) {
    if (!state || !state.goals || !validAccount(goalId) ||
        !Object.hasOwn(state.goals, goalId)) return fail("invalid-goal");
    return done({ goalId, total: state.goals[goalId] });
  }

  const api = Object.freeze({ createPoll, castVote, pollResults,
    toggleReaction, reactionCounts, createPointState, giftPoints,
    awardPoints, supportGoal, goalProgress });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CampusCulture = api;
})(globalThis);
