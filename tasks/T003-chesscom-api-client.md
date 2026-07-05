---
id: T003
title: Chess.com API client
phase: 1
status: done
owner: implementer/sonnet/2026-07-04
depends_on: [T001]
---

## Goal
A typed, rate-respectful client for the Chess.com public API — the only module in the codebase allowed to talk to it.

## Context
Implement exactly against docs/reference/chesscom-api.md. Serial request queue is mandatory (parallel bursts get 429s).

## Acceptance criteria
- [x] `src/lib/chesscom/`: `getProfile(username)`, `getStats(username)`, `getArchives(username)`, `getMonth(username, year, month)` with full TS types for the fields the app uses
- [x] All requests flow through one serial queue with a descriptive User-Agent and retry-with-backoff (3 attempts) on 429/5xx/network errors
- [x] 404 on profile surfaces as a typed `UserNotFound` error, distinct from network failure
- [x] Month results filtered to `time_class === "rapid" && rules === "chess"` via an exported helper
- [x] Unit tests with mocked fetch: happy path, 404, 429-then-success, filtering

## Files
`src/lib/chesscom/**`.

## Out of scope
Persistence (T005); PGN parsing (T004); UI (T006).

## Completion notes

Built the full client in `src/lib/chesscom/`:

- `types.ts` — TS types for the profile, stats, archives, month/game response shapes, scoped to the fields listed in `docs/reference/chesscom-api.md`.
- `errors.ts` — `UserNotFound` (404 on profile/stats/archives/month, carries the username) and `ChessComRequestError` (network/429/5xx exhaustion, carries url + status).
- `queue.ts` — single module-level serial queue (`enqueue`); every request chains onto a shared `tail` promise so calls are strictly one-at-a-time regardless of caller concurrency. Retries up to 3 attempts with exponential backoff (300ms base) on 429/5xx/network errors; 404 is never retried. Sends a descriptive `User-Agent` header.
- `client.ts` — `getProfile`, `getStats`, `getArchives`, `getMonth(username, year, month)` (zero-pads month), all lowercase the username per the API's case-insensitivity note, and `filterRapidChessGames` (exported helper: `time_class === 'rapid' && rules === 'chess'`).
- `index.ts` — barrel export of the above.
- `client.test.ts` — 6 tests with mocked global `fetch` (using fake timers for backoff delays): happy path (`getProfile`, asserts URL + User-Agent header), 404 → `UserNotFound`, 429-then-success retry, persistent-503 exhausts retries → `ChessComRequestError`, `getMonth` zero-pads/lowercases, and `filterRapidChessGames` keeps only rapid+chess games.

Gate results: `npm run check` (typecheck + lint + test:run) all green — 2 test files, 7 tests passed. `npm run build` also succeeds.

No deviations from the spec or ADRs were needed.
