---
id: T035
title: Navigation redesign — sidebar, no Start tab, profile switcher
phase: 7
status: in-progress
owner: "implementer/sonnet/2026-07-06"
depends_on: []
---

## Goal
Replace the four-tab top navigation with the owner-approved model: left sidebar on desktop, bottom tabs on mobile, onboarding demoted from a nav destination to an entry state, and a way to see/switch the active username from anywhere.

## Context
Direct product-owner feedback (2026-07-06): "four tab layout at the top doesn't make sense — maybe have the options in the left navigation panel. If I want to change the username, I have no way to do so. I don't like the Start tab." Navigation model is now specified in docs/PRODUCT.md ("Navigation model" section) — implement that spec. T006 built profile-switch accessors (ADR-0006) but the affordance is evidently not reachable; surface it here.

## Acceptance criteria
- [ ] ≥768px: persistent left sidebar — app name top; nav items Analyze, Report, Drills; profile block at the bottom (username, rapid rating) opening a menu with "Switch user" and "Re-sync". No top tab bar remains.
- [ ] <768px (verify at 375px): bottom tab bar with the three destinations + slim top bar (app name + tappable profile chip → same switch menu). Content column unchanged.
- [ ] "Start" is gone as a destination. Route policy: no active profile → `/` shows onboarding; active profile → `/` redirects to `/report` (or `/analyze` while the initial backfill is incomplete). Deep links to `/analyze`, `/report`, `/drills` with no profile redirect to onboarding.
- [ ] "Switch user" reuses the onboarding username flow, lists existing local profiles for one-tap switching, and never deletes another profile's data (ADR-0006) — switching and returning restores the first profile's report unchanged
- [ ] Active-nav state, keyboard focus order, and touch targets (≥44px) verified at 375/768/1280
- [ ] Routing/redirect logic unit-tested; `npm run check` green

## Files
`src/app/**` (AppLayout, routes, Screen), `src/features/onboard/**` (entry/redirect + profile list). Coordinate with T034 if simultaneous: T034 owns `src/features/analyze/**` internals; this task only relabels/relinks its route.

## Out of scope
Renaming the app (T036, depends on this); any screen's internal content; settings page.
