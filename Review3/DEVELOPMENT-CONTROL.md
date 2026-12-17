# Review 3 Development Control

This is the compact control plane for long-running AI-assisted work. It does not claim that a local result is a remote result.

## Completion state

Every task moves through these states in order:

`planned` → `implemented` → `locally-verified` → `reviewed` → `committed` → `pushed` → `remote-verified`.

An unchecked state is not described as complete. A blocked task records the blocker and independent work continues.

## Per-session protocol

1. Read `AGENTS.md`, `Review3/HANDOFF.md`, `Review3/PROGRESS.md` and this file.
2. Run a read-only environment and Git preflight before editing.
3. Claim one task in `Review3/TASKS.md`; do not edit a file already claimed by another agent.
4. Make one coherent change, run the smallest relevant test, and record the command and result.
5. Commit with a Conventional Commit message after `git diff --check`.
6. Push only when remote delivery is in scope; never force push.
7. Verify the remote SHA/CI state and update `PROGRESS.md` and `HANDOFF.md` before ending.

## Evidence rule

Numbers in reports must come from an executed command or a clearly labelled historical result. Planned tests, mocked services and prototype-only permissions must be labelled as such.

## Handoff minimum

The next session must learn the current branch, HEAD, changed files, last verified command, open risks and next task without rereading the full repository.
