---
id: T014
title: Leak detail with evidence positions
phase: 4
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T013]
---

## Goal
Tapping a leak shows the actual positions from the user's games: board, what they played, what was better, and the game link.

## Context
This screen creates trust in the diagnosis. Introduce the shared board component here (`src/features/shared/Board.tsx` wrapping react-chessboard) — T016 reuses it, so keep it presentation-only (fen + optional arrows/highlights in, move events out).

## Acceptance criteria
- [ ] Shared `Board` component: renders a FEN, supports highlight squares and a drawn arrow for the best move, responsive sizing
- [ ] Leak detail route lists evidence positions (newest first): board at fenBefore, "you played X" vs "best was Y" (SAN), winP drop, provenance line (opponent, date) and link to the game on chess.com
- [ ] Per-leak explainer paragraph from the copy module (what this leak is, why it costs rating)
- [ ] Handles leaks whose evidence is games rather than moves (conversion, opening, tilt) with a game-list presentation
- [ ] Works at 375px; `npm run check` green

## Files
`src/features/report/detail/**`, `src/features/shared/Board.tsx`.

## Out of scope
Interactive move input (T016); eval graphs (nice-to-have, defer).
