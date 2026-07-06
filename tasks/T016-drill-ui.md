---
id: T016
title: Drill screen with interactive board
phase: 5
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T014, T015]
---

## Goal
The daily training experience: play the solution on an interactive board, get feedback, see the provenance.

## Context
UX per docs/PRODUCT.md screen 4. Reuses the shared `Board` from T014 with move input enabled. The provenance line ("From your game on 12 Jun — you played Qxb2 here and lost") is a product principle: always visible on every card. Queue comes from the scheduler (T017); until T017 merges, use dueAt ordering directly.

## Acceptance criteria
- [x] Card flow: board at fen, side-to-move indicator, provenance line, "find the better move" prompt, progress "N of M"
- [x] User drags/taps a move: correct → advance through solution line (engine replies auto-played); wrong → gentle shake + retry; the user's original game move gets a distinct "that's what you played" response
- [x] Hint (highlight the piece to move) and "show solution" (animate the line) actions
- [x] Result (solved cleanly / with hints / failed) reported to the SRS update hook
- [x] Empty state when no cards due; session summary at queue end
- [x] Works at 375px with touch; `npm run check` green

## Files
`src/features/drills/**`.

## Out of scope
SRS math (T017); drill generation (T015).

## Completion notes

Built the full drill screen under `src/features/drills/`:

- `session.ts` — pure-ish session/queue state machine (no React import): `getDailyQueue`
  (dueAt-filtered, newest-mistake-first, capped at 6 — per this task's Context, using dueAt
  ordering directly since T017 hadn't merged), `startCardSession`/`attemptMove` (replays the
  solution line move-by-move via chess.js, auto-plays the opponent's reply), `isOriginalMistake`
  (distinct "that's what you played" detection), `hintSquare`, `markHintUsed`, `showSolution`,
  `remainingLinePositions` (for animating "show solution"), and `gradeSession` (clean/with-hints/
  failed). Fully unit tested in `session.test.ts` (20 tests) with real chess.js fixtures (a mate-in-1
  and a 2-ply king-shuffle fixture).
- `InteractiveBoard.tsx` — a new draggable/tappable board wrapping `react-chessboard` directly
  (Board.tsx from T014 is presentation-only by its own design and exposes no drag props; see
  Deviations entry below). Supports drag-and-drop and tap-to-move, hint/shake square highlighting,
  defaults promotion to queen (no picker in MVP). Smoke-tested in `InteractiveBoard.test.tsx`.
- `useDrillSession.ts` — the DB-touching hook (same pattern as `report/useReport.ts`): loads the
  due queue, tracks per-card session state, and exposes `finishCurrentCard` which grades the
  session and calls a pluggable `SrsResultHook` (`defaultSrsResultHook` placeholder — bumps `dueAt`
  by a fixed delay per grade) that T017 replaces once its real SM-2 scheduler lands ("Wired into
  the T016 result hook" is T017's own stated AC).
- `index.tsx` — the screen: card flow (board, side-to-move text, provenance line, prompt, "N of M"
  progress), wrong-move shake + retry, distinct "that's what you played" message, Hint/Show
  solution buttons (show solution animates through the remaining line one ply at a time before
  completing), grade preview text, empty state, and end-of-queue session summary (counts by grade).
- Tests: `index.test.tsx` (8 integration tests against a real in-memory Dexie via fake-indexeddb,
  clicking board squares by `[data-square]` rather than drag simulation).

`npm run check` (typecheck + lint + full test suite: 35 files / 407 tests) is green, re-run several
times for stability given a bug found mid-task (see Deviations). `npm run build` succeeds.

### Gotchas for the next agent
- react-chessboard squares are plain divs keyed by `data-square="<square>"`, not buttons or
  testids — tests click those directly (`clickSquare` helper) rather than simulating HTML5 drag
  events, which are unreliable in jsdom.
- chess.js's `.move()` throws "Invalid move" if you pass a concatenated LAN string with a stray
  promotion suffix on a non-promotion move (e.g. `"a1a8q"` for a plain rook move). Always pass the
  object form `{from, to, promotion?}` — chess.js ignores an extraneous `promotion` field on a
  non-pawn move. `session.ts`'s `UserMoveInput` type encodes this.
- See the Deviations entry (2026-07-06 · T016) for a real bug found and fixed in
  `useDrillSession`'s `now` handling — anyone building on this hook (T017) should keep `now`
  captured once, not recomputed per render.
