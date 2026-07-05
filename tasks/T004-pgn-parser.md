---
id: T004
title: PGN parser with clock extraction
phase: 1
status: done
owner: "implementer/sonnet/2026-07-04"
depends_on: [T001]
---

## Goal
Turn a raw Chess.com game object into the normalized `Game` model: moves with FEN-after and clock seconds, plus metadata.

## Context
PGN format specifics in docs/reference/chesscom-api.md (`%clk` comments at 0.1s precision). Use chess.js for move replay/FEN generation; extract clocks from comments yourself. Target model is the `games` table shape in docs/ARCHITECTURE.md. Time-per-move derives from clock deltas plus increment (parse `time_control` "600+5" forms).

## Acceptance criteria
- [x] `src/lib/pgn/`: `parseGame(raw: ChesscomGame): Game | ParseFailure` — never throws
- [x] Each move: SAN, `fenAfter`, `clockSecs` (remaining, 0.1s precision), `timeSpentSecs` (delta + increment, clamped ≥0)
- [x] Metadata: players, ratings, per-player result enums, ECO, ecoUrl, timeControl (base+increment parsed), endTime, termination
- [x] Malformed PGN → `ParseFailure` with reason; batch helper returns `{ games, failures }`
- [x] Fixtures in `src/test/fixtures/`: ≥3 real Chess.com PGNs (win/loss/draw, one with increment); tests cover clock math and failure path

## Files
`src/lib/pgn/**`, `src/test/fixtures/**`.

## Out of scope
Fetching (T003); storage (T005); any evaluation.

## Completion notes

Built `src/lib/pgn/`:
- `types.ts` — `ChesscomGame` (raw input, scoped to fields this module needs since T003's client type doesn't exist yet — T003 should reuse/align with this shape when it lands), `Game`/`GameMove`/`PlayerInfo`/`TimeControl` (normalized output matching the `games` table shape in ARCHITECTURE.md), `ParseFailure`, `ParseBatchResult`.
- `clock.ts` — `parseClockComment` (regex on `[%clk H:MM:SS(.S)]`, rounds to 0.1s to avoid float noise), `parseTimeControl` (`"600"` / `"600+5"` forms, falls back to `{0,0}` for non-standard forms like daily's `"1/259200"`), `computeTimeSpent` (prevClock - currClock + increment, clamped ≥0).
- `index.ts` — `parseGame` uses chess.js (`Chess.loadPgn` + `history({verbose:true})` + `getComments()`, zipped by index since both are emitted in move order) wrapped in try/catch so malformed PGN never throws; `parseGames` batches into `{ games, failures }`.

Added `chess.js` (sanctioned by ADR-0002, was missing from `package.json`) via `npm install chess.js` — now `^1.4.0` in dependencies.

Fixtures in `src/test/fixtures/`: three real Chess.com game JSON objects fetched live from the public API (`win-no-increment.json` — GothamChess vs 1000EloMahtog, 600 base, resignation; `loss-checkmate.json` — same players, 600 base, checkmate; `draw-with-increment.json` — Hikaru rapid game, 600+2, draw by repetition). Chosen for short move counts to keep fixtures readable while covering win/loss/draw and base-only/with-increment time controls.

Gotcha worth flagging for T003: the Chess.com JSON `eco` field is actually a URL (same shape as `ECOUrl`), not the short ECO code — the short code (`"D00"`) only appears in the PGN `ECO` header. Parser prefers `headers.ECO` for the short code and `headers.ECOUrl ?? raw.eco` for the URL. T003 should not assume `raw.eco` is a short code when building its typed client.

Gate: `npm run check` (typecheck + lint + test) and `npm run build` both pass. 26 tests total (10 clock.test.ts, 15 index.test.ts [pgn], 1 pre-existing sample.test.ts).
