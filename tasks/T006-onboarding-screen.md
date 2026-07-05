---
id: T006
title: Onboarding screen and game import
phase: 1
status: in-progress
owner: "implementer/sonnet/2026-07-05"
depends_on: [T002, T003, T004, T005]
---

## Goal
The username-in, games-imported entry flow: validate the user exists, fetch their Rapid games, parse, persist, and hand off to the analyze screen.

## Context
UX per docs/PRODUCT.md screen 1: one field, no signup, no onboarding questions. Import newest months first; cap initial backfill at the most recent 100 rapid games (constant in one config module). Show live progress ("fetched 3 of 14 months · 61 rapid games").

## Acceptance criteria
- [ ] Username field with submit; invalid user → inline "user not found"; network failure → retry affordance (never a blank screen)
- [ ] On success shows profile (username, rapid rating, avatar if available) and imports games newest-first up to the cap
- [ ] Games parsed (T004) and persisted (T005) as months arrive; parse failures counted, not fatal
- [ ] `profiles` row upserted and `meta.activeUsername` set; revisiting the app with an active profile skips straight to report/analyze
- [ ] Entering a different username creates/activates a separate profile (ADR-0006) — existing profiles' data untouched; a small "switch user" affordance exists wherever the username is displayed
- [ ] Navigates to `/analyze` when import completes (or immediately once ≥1 game is stored, with import continuing)
- [ ] Works at 375px; `npm run check` green

## Files
`src/features/onboard/**`, `src/lib/import.ts` (orchestration).

## Out of scope
Engine analysis (T008); progress-of-analysis UI (T009).
