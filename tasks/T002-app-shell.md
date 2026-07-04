---
id: T002
title: App shell, routing, responsive layout
phase: 0
status: in-progress
owner: implementer/sonnet/2026-07-04
depends_on: [T001]
---

## Goal
Mobile-first app shell with client-side routing between the four screens so feature tasks each land into an existing slot.

## Context
Screens per docs/PRODUCT.md: onboard (`/`), analyze (`/analyze`), report (`/report`), drills (`/drills`). Use react-router. Placeholder content per screen is fine.

## Acceptance criteria
- [ ] Routes for the four screens render placeholder components from `src/features/<screen>/`
- [ ] Layout: single column at 375px; max-width container centered at ≥768px; bottom tab bar on mobile, top nav on desktop
- [ ] A shared `<Screen>` layout component handles safe-area padding and page titles
- [ ] Zustand store scaffold in `src/app/store.ts` with a `username` slice
- [ ] `npm run check` green

## Files
`src/app/**`, `src/features/*/index.tsx` placeholders.

## Out of scope
Real screen content; any data fetching.
