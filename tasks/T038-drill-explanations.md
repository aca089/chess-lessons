---
id: T038
title: Drill explanations — why the best move works, why yours fails
phase: 8
status: in-progress
owner: implementer/sonnet/2026-07-07
depends_on: []
---

## Goal
Turn drills from graded puzzles into teaching moments: after every drill, explain in plain language why the solution works and why the player's original move loses.

## Context
Owner decision 2026-07-06 (twice in one review — this is the heart of "help people learn"), now a product principle in docs/PRODUCT.md ("Teach, don't just grade"). No LLM available (ADR-0001: no paid services) — explanations are template-based, synthesized from data we already have or can compute on-device: the motif classification (T011's checkers are reusable pure functions), the deep-pass best line, winP before/after, material accounting along a line, and mate detection. An LLM-written-prose upgrade is a future ADR, not this task.

For "why your move fails" the card stores the user's move but not its refutation — compute it on demand with the existing engine (`evaluate` on the position after the user's move, movetime-bounded), then cache it on the drill card so it's computed once.

## Acceptance criteria
- [ ] `src/lib/drills/explain.ts` (pure): `explainBest(fen, solutionLine, motif?) → Explanation` — states what the move achieves: mate in N, wins material (piece + how, using motif language: "forks king and rook"), escapes/saves, or keeps a winning advantage; includes the key follow-up moves in SAN
- [ ] `explainUserMove(fen, userMove, refutationLine, evalAfter) → Explanation` — states the punishment: opponent's best reply and its consequence ("Qxb2 runs into Rb1 — the queen is trapped; you go from +2.1 to −3.4")
- [ ] Honesty rule: when templates can't name a specific mechanism, fall back to the eval story ("this keeps your +5 advantage; your move gave most of it back") — never emit a wrong specific claim (same philosophy as T011's motif fallback)
- [ ] Drill UI: solving (or revealing) a card shows "Why this works" with the solution line steppable on the board; failing additionally shows "Why your move doesn't work" with the refutation steppable; refutation computed on demand via the engine and cached on the card
- [ ] Numbers shown to users are winP/eval framed simply (reuse existing formatting conventions from leak detail)
- [ ] Unit tests: fixture cards per motif (fork/pin/back-rank/hanging/mate) assert the templated prose names the right mechanism, piece, and squares; fallback path tested; `npm run check` green

## Files
`src/lib/drills/explain.ts` (+ tests), `src/features/drills/**` (explanation panels, line stepper), minor reuse of `src/engine` evaluate API (no engine internals changes).

## Out of scope
LLM prose (future ADR); explanations on the leak-detail evidence list (natural follow-up, file it if cheap); practice-library cards (T039 reuses this module).
