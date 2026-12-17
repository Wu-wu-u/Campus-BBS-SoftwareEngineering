# Review 3 Demo Runbook

## Purpose

This runbook turns the prototype into a repeatable, evidence-based demonstration. It separates browser behaviour implemented in the prototype from server responsibilities represented only by the design.

## Preconditions

1. Start the static server from the repository root: `python -m http.server 8000`.
2. Open the prototype entry page under `assets/UI原型/index.html`.
3. Use a fresh browser profile, or clear the prototype origin's local storage before recording.
4. Keep the browser console visible during the first run; a clean console is part of the evidence.

## Five-minute realistic journey

| Step | Actor | Action | Expected evidence |
|---|---|---|---|
| 1 | Student A | Search a keyword, change the board filter, sort and move to page 2 | Result count, matched keyword, pagination state |
| 2 | Student A | Open a post, favourite it, add a reply and a nested reply | Detail view, edited/replied markers, persisted state |
| 3 | Student B | Switch account and open the same post | Account-specific favourite/anonymous identity is not leaked |
| 4 | Student B | Submit a report, then refresh | One pending report remains; duplicate submission is blocked |
| 5 | Moderator | Open the moderation console and inspect the report | Reason, target post, pending status and action buttons |
| 6 | Moderator | Hide or dismiss the report, then revisit content management | The same state appears in both views and after refresh |
| 7 | Student A | Open points and support a campus goal | Ledger entry and goal total change exactly once |

## Exception journey

- Submit an empty post/reply and show inline validation.
- Trigger the report rate limit and show the cooldown message.
- Use the storage-failure test hook from the browser regression suite and verify rollback.
- Switch to a muted account and show that write actions are disabled while reading remains available.
- Resize to 390px and check that tables, controls, focus rings and the back path remain usable.

## Boundary statement

The current page is a front-end prototype. `localStorage` is a deterministic persistence substitute, not an authorization mechanism. A production implementation must move authentication, RBAC, rate limiting, moderation audit logs, idempotency and transactional point changes to the server/database layer.

## Evidence naming

Use `Review3/screenshots/demo-01-search.png` through `demo-07-points.png`. Record browser, commit SHA, viewport, and whether the origin was reset in the evidence log.
