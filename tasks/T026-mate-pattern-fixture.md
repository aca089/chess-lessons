---
id: T026
title: Complete the mate-pattern fixture set (T011 AC remedy)
phase: 3
status: done
owner: implementer/sonnet/2026-07-05
depends_on: []
---

## Goal
Bring the mate-pattern positive fixtures up to the ≥4 hand-verified positions T011's acceptance criteria require.

## Context
M1 review major M4 (docs/reviews/M1-review-2026-07-05.md). T011's AC "≥4 hand-verified positions per motif (positive)" was checked while `src/lib/diagnosis/motifs/fixtures.ts` contains only 3 `mate-pattern` positives (its own completion notes say "mate-pattern ×3"). Add at least one more hand-verified non-back-rank mate position (e.g. a smothered mate or a mating attack ending mid-board) and record the mechanical verification (legal-move check against chess.js) in the fixture comment, per the existing fixture style.

## Acceptance criteria
- [x] ≥4 `mate-pattern` positive fixtures, each hand-verified with a verification note; classifier tests pass on all
- [x] Quick audit pass over the other motifs' fixture counts against the AC (≥4 positives each), fixing any other shortfall found
- [x] `npm run check` green

## Files
`src/lib/diagnosis/motifs/fixtures.ts`, `src/lib/diagnosis/motifs/classify.test.ts`

## Out of scope
Checker logic changes (T022).

## Completion notes

Added a fourth `mate-pattern` positive fixture, `smothered-mate-knight-f7`
(`src/lib/diagnosis/motifs/fixtures.ts`): Black king h8 boxed in by its own
rook (g8) and pawns (g7, h7), White knight g5-f7 delivers checkmate. Verified
mechanically via a one-off Node script using chess.js: `new Chess(fenBefore)`,
`chess.move('Nf7#')` returns a legal move object (`from: g5, to: f7, piece:
'n'`), `chess.isCheckmate()` is `true` afterward, and Black's legal move list
is empty. Because the mating piece is a knight (not rook/queen), `classify.ts`
cannot route it to `back-rank`, so it lands on `mate-pattern` as intended —
distinct in king position and box shape from the pre-existing `knight-mate-f7`
fixture (different color to move, different king file).

Audit of the other six motifs (`back-rank`, `fork`, `pin-skewer`,
`discovered-attack`, `trapped-piece`, `material-capture`) confirmed each
already had exactly 4 positive fixtures — counted programmatically from
`fixtures.ts` (positives block only, excluding the near-miss negatives which
share the same `expected` values). No other shortfall found; no changes made
to `classify.test.ts` since it iterates `POSITIVE_FIXTURES`/`NEGATIVE_FIXTURES`
generically and needed no edits to pick up the new fixture.

`npm run check`: 296/296 tests pass (up from 288; the new fixture adds one
`classifyMotif — positive fixtures` case), typecheck and lint clean.
`npm run build` succeeds.

Gotcha reproduced and resolved per the existing T006/T008 notes in
`implementation-notes.md`: this worktree had no local `node_modules`, causing
`stockfishWorker.test.ts` to fail with `Denied ID .../node_modules/stockfish/...`
because Vite's fs-serve boundary rejected a `?url` import resolving into the
main checkout's `node_modules`. Ran `npm install` inside the worktree, which
fixed it — no code defect, no action needed on `main`. Not re-logged as a new
deviation since it's already documented.

Files touched: `src/lib/diagnosis/motifs/fixtures.ts` (fixture added),
`tasks/T026-mate-pattern-fixture.md`, `tasks/TASKS.md` (claim/done).
