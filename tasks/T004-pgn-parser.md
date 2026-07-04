---
id: T004
title: PGN parser with clock extraction
phase: 1
status: in-progress
owner: "implementer/sonnet/2026-07-04"
depends_on: [T001]
---

## Goal
Turn a raw Chess.com game object into the normalized `Game` model: moves with FEN-after and clock seconds, plus metadata.

## Context
PGN format specifics in docs/reference/chesscom-api.md (`%clk` comments at 0.1s precision). Use chess.js for move replay/FEN generation; extract clocks from comments yourself. Target model is the `games` table shape in docs/ARCHITECTURE.md. Time-per-move derives from clock deltas plus increment (parse `time_control` "600+5" forms).

## Acceptance criteria
- [ ] `src/lib/pgn/`: `parseGame(raw: ChesscomGame): Game | ParseFailure` — never throws
- [ ] Each move: SAN, `fenAfter`, `clockSecs` (remaining, 0.1s precision), `timeSpentSecs` (delta + increment, clamped ≥0)
- [ ] Metadata: players, ratings, per-player result enums, ECO, ecoUrl, timeControl (base+increment parsed), endTime, termination
- [ ] Malformed PGN → `ParseFailure` with reason; batch helper returns `{ games, failures }`
- [ ] Fixtures in `src/test/fixtures/`: ≥3 real Chess.com PGNs (win/loss/draw, one with increment); tests cover clock math and failure path

## Files
`src/lib/pgn/**`, `src/test/fixtures/**`.

## Out of scope
Fetching (T003); storage (T005); any evaluation.
