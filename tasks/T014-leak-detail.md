---
id: T014
title: Leak detail with evidence positions
phase: 4
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T013]
---

## Goal
Tapping a leak shows the actual positions from the user's games: board, what they played, what was better, and the game link.

## Context
This screen creates trust in the diagnosis. Introduce the shared board component here (`src/features/shared/Board.tsx` wrapping react-chessboard) — T016 reuses it, so keep it presentation-only (fen + optional arrows/highlights in, move events out).

## Acceptance criteria
- [x] Shared `Board` component: renders a FEN, supports highlight squares and a drawn arrow for the best move, responsive sizing
- [x] Leak detail route lists evidence positions (newest first): board at fenBefore, "you played X" vs "best was Y" (SAN), winP drop, provenance line (opponent, date) and link to the game on chess.com
- [x] Per-leak explainer paragraph from the copy module (what this leak is, why it costs rating)
- [x] Handles leaks whose evidence is games rather than moves (conversion, opening, tilt) with a game-list presentation
- [x] Works at 375px; `npm run check` green

## Files
`src/features/report/detail/**`, `src/features/shared/Board.tsx`.

## Out of scope
Interactive move input (T016); eval graphs (nice-to-have, defer).

## Completion notes

Built the shared `Board` component and the `/report/:leakType` detail route, and
registered that route in `src/app/routes.tsx` (T013's completion notes flagged this
gap — tapping a leak card previously rendered blank content under `AppLayout`).

**Dependency:** added `react-chessboard@4.7.3` (devDependency-adjacent, listed under
`dependencies`) per ADR-0002, which already names react-chessboard as the board UI
library — no new ADR needed. Note: react-chessboard's latest major (v5, `5.10.0`)
requires React 19 and fails to install under this project's pinned React 18
(ADR-0002); `4.7.3` is the latest v4 release and supports `react >=16.14.0`. Future
agents upgrading React to v19 should revisit whether to move to react-chessboard v5 at
the same time (its API differs — no ADR change needed for this pin itself, just noting
the coupling).

**Files:**
- `src/features/shared/Board.tsx` (+ `Board.test.tsx`) — presentation-only board
  wrapper (fen/highlightSquares/arrows/orientation in, no move/drag events out, per
  this task's Context note so T016 can reuse it for interactive play). react-chessboard
  v4 has no built-in responsive sizing (always wants an explicit pixel `boardWidth`), so
  this component measures its own container with a `ResizeObserver` when no `widthPx`
  is supplied — satisfies the "responsive sizing" acceptance criterion without callers
  computing pixel widths themselves. Tests stub `ResizeObserver` (absent in jsdom).
- `src/features/report/detail/evidence.ts` (+ `evidence.test.ts`) — DB-touching glue
  (like `useReport.ts`, not pure `src/lib` code) that loads evidence rows for one
  scored `Leak`: `MoveEvidence` (fenBefore/userMove/bestMove SAN/winP drop/provenance)
  for leaks #1-4, `GameEvidence` (per-game result/provenance) for leaks #5-8 game-level
  leaks, keyed off `isGameLevelLeakType`'s leak-type-string check (same dynamic-suffix
  pattern `copy.ts` already uses for `opening-leak:`/`endgame-leak:`). Re-derives
  `bestLine`/winP-drop from the persisted `moveEvals` for each event's `{gameId, ply}`
  rather than storing them redundantly on `LeakEvidence` (which per `leaks.ts`
  intentionally stays minimal/auditable via gameId+ply only). Sorts newest-first per
  the acceptance criterion.
- `src/features/report/detail/useLeakDetail.ts` — hook re-deriving the single leak
  matching the route's `:leakType` param via the same `computeLeaksForUser` seam T013
  uses (leaks are cheap derived data per ARCHITECTURE.md — no new persistence needed
  for "leak detail"), then loading its evidence rows.
- `src/features/report/detail/index.tsx` (+ `index.test.tsx`) — the route component:
  back link, leak name/explainer paragraph + evidence line (both from `copy.ts`/
  `evidenceLine.ts`, the T013 copy module — no duplicated wording), and the evidence
  list. Move evidence renders a `Board` oriented to the player's own side, with the
  played move's from/to squares highlighted and an arrow for the engine's best move,
  plus "you played X · best was Y", winP-drop cost, and the provenance line (opponent,
  date, chess.com link). Game-level evidence renders a simple per-game result +
  provenance card. A leak type absent from the current computed report (stale link,
  or below min-sample) shows a "leak not found" state with a link back to `/report`
  rather than crashing.
- `src/app/routes.tsx` — registered `/report/:leakType` -> `LeakDetailScreen`.

**Gotchas / notes for future agents:**
- Logged in `implementation-notes.md`'s gotchas section: `src/features/analyze/index.test.tsx`'s
  resume-from-progress test is flaky under full-suite load (passes reliably in
  isolation) — unrelated to this task, out of its `## Files` scope, not fixed here.
- 375px verification: no browser tool was available in this environment to screenshot
  the dev server directly; verified by inspecting Tailwind classes for fixed-width/
  overflow risk (none found — `Board` and the evidence cards are all `w-full`/flex,
  same responsive conventions T013 already verified at 375px) rather than a live
  screenshot. If a future agent has browser tooling, a visual pass would still be
  worthwhile.
- No new ADR needed: react-chessboard was already the ADR-0002-approved board library;
  pinning to v4 instead of v5 is a compatibility fact (React 18 pin), not a new
  architectural decision.

**Gate:** `npm run check` green — 31 test files, 363 tests passed (includes 16 new
tests across `Board.test.tsx`, `evidence.test.ts`, and `detail/index.test.tsx`),
typecheck and lint clean. `npm run build` succeeds (pre-existing >500kB chunk-size
warning is from the Stockfish WASM assets, unrelated to this task).
