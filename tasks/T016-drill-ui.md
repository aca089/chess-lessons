---
id: T016
title: Drill screen with interactive board
phase: 5
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T014, T015]
---

## Goal
The daily training experience: play the solution on an interactive board, get feedback, see the provenance.

## Context
UX per docs/PRODUCT.md screen 4. Reuses the shared `Board` from T014 with move input enabled. The provenance line ("From your game on 12 Jun — you played Qxb2 here and lost") is a product principle: always visible on every card. Queue comes from the scheduler (T017); until T017 merges, use dueAt ordering directly.

## Acceptance criteria
- [ ] Card flow: board at fen, side-to-move indicator, provenance line, "find the better move" prompt, progress "N of M"
- [ ] User drags/taps a move: correct → advance through solution line (engine replies auto-played); wrong → gentle shake + retry; the user's original game move gets a distinct "that's what you played" response
- [ ] Hint (highlight the piece to move) and "show solution" (animate the line) actions
- [ ] Result (solved cleanly / with hints / failed) reported to the SRS update hook
- [ ] Empty state when no cards due; session summary at queue end
- [ ] Works at 375px with touch; `npm run check` green

## Files
`src/features/drills/**`.

## Out of scope
SRS math (T017); drill generation (T015).
