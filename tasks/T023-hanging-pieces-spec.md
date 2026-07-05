---
id: T023
title: Implement leak #3 (hanging pieces) per spec; remove double-counting
phase: 3
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T022]
---

## Goal
Detect hanging pieces by the taxonomy's actual rule — best reply wins ≥3 pts via a single capture of an undefended/underdefended piece — and stop counting the same event under both leak #3 and `missed-tactics:material-capture`.

## Context
M1 review major M1 (docs/reviews/M1-review-2026-07-05.md). `detectHangingPieces` (`src/lib/diagnosis/leaks.ts:184-196`) currently proxies the rule with "motif classified as `material-capture`" — the classifier's fallback bucket, which contains everything unclassifiable, including non-capture best lines. And every hit is simultaneously counted in `missed-tactics:material-capture`, double-charging Elo cost across the ranked list (visible in the real M1 output: 8 + 13 games with overlapping events). Implement the spec check directly on `fenBefore` + best line (first move is a capture; captured piece ≥3 pts or wins ≥3 net; victim undefended or underdefended — `motifs/board.ts` primitives and chess.js `attackers()` cover this). Decide and document the disjointness rule (spec-faithful reading: a hanging-piece blunder is leak #3, not also a leak-#4 motif row) — if the taxonomy needs clarifying, propose it via ADR.

## Acceptance criteria
- [ ] Leak #3 rule implemented per spec: single capture, ≥3 pts, undefended/underdefended victim; unit tests with hand-verified positive and near-miss negative positions (defended victim, multi-move win, non-capture best line)
- [ ] An event counts toward at most one of leak #3 and `missed-tactics:material-capture`; test proving no event id appears in both
- [ ] Determinism test still passes; `npm run check` green
- [ ] Any taxonomy reinterpretation logged as a deviation or proposed ADR

## Files
`src/lib/diagnosis/leaks.ts`, `src/lib/diagnosis/leaks.test.ts`

## Out of scope
Motif checker internals (T022); game-level leak scoring (T025).
