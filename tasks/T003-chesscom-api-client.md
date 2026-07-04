---
id: T003
title: Chess.com API client
phase: 1
status: in-progress
owner: implementer/sonnet/2026-07-04
depends_on: [T001]
---

## Goal
A typed, rate-respectful client for the Chess.com public API — the only module in the codebase allowed to talk to it.

## Context
Implement exactly against docs/reference/chesscom-api.md. Serial request queue is mandatory (parallel bursts get 429s).

## Acceptance criteria
- [ ] `src/lib/chesscom/`: `getProfile(username)`, `getStats(username)`, `getArchives(username)`, `getMonth(username, year, month)` with full TS types for the fields the app uses
- [ ] All requests flow through one serial queue with a descriptive User-Agent and retry-with-backoff (3 attempts) on 429/5xx/network errors
- [ ] 404 on profile surfaces as a typed `UserNotFound` error, distinct from network failure
- [ ] Month results filtered to `time_class === "rapid" && rules === "chess"` via an exported helper
- [ ] Unit tests with mocked fetch: happy path, 404, 429-then-success, filtering

## Files
`src/lib/chesscom/**`.

## Out of scope
Persistence (T005); PGN parsing (T004); UI (T006).
