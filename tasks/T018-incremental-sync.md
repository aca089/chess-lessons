---
id: T018
title: Incremental sync and report deltas
phase: 6
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T012]
---

## Goal
The return-visit loop: fetch only new games, analyze them fast, and tell the user what changed.

## Context
Sync strategy in docs/reference/chesscom-api.md (month granularity, dedupe by uuid, If-None-Match on current month). Delta framing per docs/PRODUCT.md screen 5: compare leak metrics over trailing windows (e.g. last 30 games vs previous 30), e.g. "fast-move blunders down 40% over your last 30 games".

## Acceptance criteria
- [ ] On app open with existing data: fetch months since lastSyncAt, dedupe, parse, persist, queue for analysis automatically
- [ ] New-game analysis prioritized ahead of any unfinished backfill
- [ ] `computeDeltas(events, windowSize=30) → LeakDelta[]`: per-leak rate change between trailing windows, only reported when both windows meet min samples
- [ ] Report/home surfaces deltas with plain-language framing (improved / worsened / steady)
- [ ] Sync status affordance (last synced, N new games) and manual refresh
- [ ] Tests: dedupe, window math, below-sample suppression

## Files
`src/lib/sync.ts`, `src/lib/diagnosis/deltas.ts`, small UI touches in report/home.

## Out of scope
Push/background anything (ADR-0001); trends visualization (T020).
