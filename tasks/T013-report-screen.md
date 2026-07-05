---
id: T013
title: Leak report screen
phase: 4
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T002, T012]
---

## Goal
The diagnosis screen: top 3 leaks with names, evidence counts, Elo cost, and confidence — the "that is exactly what I do" moment.

## Context
UX per docs/PRODUCT.md screen 3. Every claim must be auditable: evidence counts and date ranges always visible ("14 blunders in under 10 seconds with 5+ minutes left · 100 games, Mar–Jul"). Below-threshold leaks go in a collapsed "collecting evidence" section. Plain-language leak names and one-line descriptions live in a single copy module so wording is consistent app-wide.

## Acceptance criteria
- [ ] Top-3 ranked leak cards: name, specific evidence line, ≈Elo badge, confidence tier, tap → detail (T014 route)
- [ ] Header states the data basis: games count, date range, rating
- [ ] "Collecting evidence" section for below-min-sample leaks; empty states for <25 games analyzed
- [ ] Report reflects live data (updates if analysis is still running in background)
- [ ] Copy module `src/features/report/copy.ts` with names/descriptions for all 8 leak types
- [ ] Works at 375px; `npm run check` green

## Files
`src/features/report/**`.

## Out of scope
Evidence position rendering (T014); trends (T020).
