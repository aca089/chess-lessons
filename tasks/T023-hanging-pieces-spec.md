---
id: T023
title: Implement leak #3 (hanging pieces) per spec; remove double-counting
phase: 3
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T022]
---

## Goal
Detect hanging pieces by the taxonomy's actual rule — best reply wins ≥3 pts via a single capture of an undefended/underdefended piece — and stop counting the same event under both leak #3 and `missed-tactics:material-capture`.

## Context
M1 review major M1 (docs/reviews/M1-review-2026-07-05.md). `detectHangingPieces` (`src/lib/diagnosis/leaks.ts:184-196`) currently proxies the rule with "motif classified as `material-capture`" — the classifier's fallback bucket, which contains everything unclassifiable, including non-capture best lines. And every hit is simultaneously counted in `missed-tactics:material-capture`, double-charging Elo cost across the ranked list (visible in the real M1 output: 8 + 13 games with overlapping events). Implement the spec check directly on `fenBefore` + best line (first move is a capture; captured piece ≥3 pts or wins ≥3 net; victim undefended or underdefended — `motifs/board.ts` primitives and chess.js `attackers()` cover this). Decide and document the disjointness rule (spec-faithful reading: a hanging-piece blunder is leak #3, not also a leak-#4 motif row) — if the taxonomy needs clarifying, propose it via ADR.

## Acceptance criteria
- [x] Leak #3 rule implemented per spec: single capture, ≥3 pts, undefended/underdefended victim; unit tests with hand-verified positive and near-miss negative positions (defended victim, multi-move win, non-capture best line)
- [x] An event counts toward at most one of leak #3 and `missed-tactics:material-capture`; test proving no event id appears in both
- [x] Determinism test still passes; `npm run check` green
- [x] Any taxonomy reinterpretation logged as a deviation or proposed ADR

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`

## Out of scope
Motif checker internals (T022); game-level leak scoring (T025).

## Completion notes

Built `isHangingPieceCapture(fenBefore, bestLine)` in `src/lib/diagnosis/leaks.ts` — a direct
spec check (not a motif-classifier proxy) with three gates: (1) the best line's first move must be
a capture; (2) the captured piece's own value must be ≥3 pts; (3) the victim must be undefended (no
recapture available to its side at `fenBefore`, via chess.js `attackers()`) or underdefended (a
recapture exists, but victim value minus the mover's attacking piece value nets ≥3 pts anyway — the
defender is too weak to make the trade even). `detectHangingPieces` now calls this directly instead
of `classifyMotif(...) !== 'material-capture'`.

Disjointness: `detectMissedTactics` now skips any event that `isHangingPieceEvent` (the same check,
gated on grade === 'blunder' to match leak #3's own gate) claims, so an event id can never appear in
both `hanging-pieces` and any `missed-tactics:*` candidate. Added an explicit cross-leak test
(`leak #3 / leak #4 disjointness`) asserting no `gameId:ply` id overlaps between the two, using two
distinct fixtures (one hanging-piece capture, one fork) to prove both leaks still populate
independently.

Rewrote `detectHangingPieces`'s test block with hand-verified positive/negative fixtures: undefended
piece (rook takes undefended bishop, net +3), underdefended piece (rook takes a queen defended only
by a pawn, net +4 after the recapture), defended-evenly near-miss (rook takes a bishop defended by
two pawns, net -2), non-capture near-miss (quiet king move), multi-move-win near-miss (fork sequence
where the key move itself isn't a capture), and sub-3pt-capture near-miss (rook takes a pawn). Each
FEN/best-line pair was hand-verified with chess.js in a scratch script before committing (captured
piece type, `attackers()` output) — see verification commands in this session; not checked in.

Files touched: `src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`,
`implementation-notes.md` (deviation log entry).

Gate: `npm run check` — typecheck clean, lint clean, 294/295 tests pass. The one failing suite
(`src/engine/stockfishWorker.test.ts`, "Denied ID .../node_modules/stockfish/..." ) is the
pre-existing, already-documented worktree artifact (empty `node_modules` in this isolated worktree
causing Vite's `?url` import to resolve outside the fs-serve boundary — see the T006/T008 gotcha
entries in `implementation-notes.md`), reproduced with zero of this task's files touched; unrelated
to T023 and will not reproduce on `main`. `npm run build` also passes cleanly.

Nothing outside `src/lib/diagnosis/leaks.ts` / `leaks.test.ts` was changed in source (motif
classifier internals, T022's scope, were not touched).
