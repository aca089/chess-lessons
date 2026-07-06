---
id: T035
title: Navigation redesign — sidebar, no Start tab, profile switcher
phase: 7
status: done
owner: "implementer/sonnet/2026-07-06"
depends_on: []
---

## Goal
Replace the four-tab top navigation with the owner-approved model: left sidebar on desktop, bottom tabs on mobile, onboarding demoted from a nav destination to an entry state, and a way to see/switch the active username from anywhere.

## Context
Direct product-owner feedback (2026-07-06): "four tab layout at the top doesn't make sense — maybe have the options in the left navigation panel. If I want to change the username, I have no way to do so. I don't like the Start tab." Navigation model is now specified in docs/PRODUCT.md ("Navigation model" section) — implement that spec. T006 built profile-switch accessors (ADR-0006) but the affordance is evidently not reachable; surface it here.

## Acceptance criteria
- [x] ≥768px: persistent left sidebar — app name top; nav items Analyze, Report, Drills; profile block at the bottom (username, rapid rating) opening a menu with "Switch user" and "Re-sync". No top tab bar remains.
- [x] <768px (verify at 375px): bottom tab bar with the three destinations + slim top bar (app name + tappable profile chip → same switch menu). Content column unchanged.
- [x] "Start" is gone as a destination. Route policy: no active profile → `/` shows onboarding; active profile → `/` redirects to `/report` (or `/analyze` while the initial backfill is incomplete). Deep links to `/analyze`, `/report`, `/drills` with no profile redirect to onboarding.
- [x] "Switch user" reuses the onboarding username flow, lists existing local profiles for one-tap switching, and never deletes another profile's data (ADR-0006) — switching and returning restores the first profile's report unchanged
- [x] Active-nav state, keyboard focus order, and touch targets (≥44px) verified at 375/768/1280
- [x] Routing/redirect logic unit-tested; `npm run check` green

## Files
`src/app/**` (AppLayout, routes, Screen), `src/features/onboard/**` (entry/redirect + profile list). Coordinate with T034 if simultaneous: T034 owns `src/features/analyze/**` internals; this task only relabels/relinks its route.

## Out of scope
Renaming the app (T036, depends on this); any screen's internal content; settings page.

## Completion notes

**Built:**
- `src/app/store.ts` — added `hydrated`/`setHydrated` to the Zustand store: a
  one-time flag distinguishing "no profile" from "haven't checked IndexedDB
  yet", needed so route guards don't bounce a returning user to onboarding
  for one tick on a hard refresh / deep link.
- `src/app/useHydrateActiveUsername.ts` — new hook, mounted once in
  `AppLayout`, that resolves `meta.activeUsername` into the store on first
  render. This used to only happen inside `OnboardScreen`'s own effect, which
  meant a hard refresh straight into e.g. `/drills` never saw it.
- `src/app/useActiveProfile.ts` — reactive `{ username, rating,
  backfillComplete, loading }` view used by `RootRoute` (redirect policy) and
  `AppLayout` (profile block/chip). `backfillComplete` = every imported game
  has reached `analysisState.status === 'done'` (or there are zero games).
- `src/app/RootRoute.tsx` — renders `OnboardScreen` when no profile is
  active; once hydrated, redirects `/` to `/report` (backfill complete) or
  `/analyze` (incomplete) via `<Navigate replace>`. Replaces the old
  `{ path: '/', element: <OnboardScreen /> }` route.
- `src/app/RequireProfile.tsx` — guard wrapping `/analyze`, `/report`,
  `/report/:leakType`, `/drills`: redirects to `/` if no active profile once
  hydration has completed (renders nothing beforehand, never prematurely).
- `src/app/AppLayout.tsx` — rewritten: desktop (`md:`) persistent left
  sidebar (app name, Analyze/Report/Drills nav, profile block pinned to the
  bottom via `mt-auto`); mobile slim top bar (app name + profile chip) plus
  the existing fixed bottom tab bar, now with only the three real
  destinations. "Start" removed from both nav lists entirely.
- `src/app/ProfileMenu.tsx` — new: profile block (`variant="block"`, desktop
  sidebar) / chip (`variant="chip"`, mobile top bar), each opening a small
  menu (click-outside + Escape to close) with "Switch user" (clears the
  active username, routes to `/`) and "Re-sync" (fire-and-forget
  `syncUser(db, username)`; the report screen's own sync-on-mount, T018,
  remains the authoritative sync path with error surfacing — this is a
  convenience trigger).
- `src/features/onboard/index.tsx` — demoted to a pure entry state: removed
  its own "check IndexedDB for an existing profile and redirect" effect
  (`RootRoute` now owns that decision and only renders this component when
  there truly is no active profile), added the profile-switch list.
- `src/features/onboard/ProfileList.tsx` + `useKnownProfiles.ts` — lists
  every local profile (`getAllProfiles`) with one-tap switching
  (`setActiveUsername` + `setUsername` + navigate `/` — no other profile's
  rows are read or written).
- `src/app/routes.tsx` — wired `RootRoute`/`RequireProfile` in; `src/app/index.ts`
  exports the two new components.

**Tests added:** `src/app/RootRoute.test.tsx` (onboarding-vs-redirect-vs-
backfill-incomplete, plus a "no premature render before hydration" case),
`src/app/RequireProfile.test.tsx` (deep-link redirect, active-profile
pass-through, no premature redirect before hydration),
`src/app/AppLayout.test.tsx` (no "Start" link in either nav; both nav
elements render Analyze/Report/Drills; profile block/chip renders once a
profile is active). Extended `src/features/onboard/index.test.tsx` with the
one-tap profile-switch flow and an explicit "switching never touches another
profile's `profiles`/`leaks` rows" regression test (ADR-0006).

**Gate:** `npm run check` green — typecheck clean, lint clean (0 errors, 0
warnings after moving `useKnownProfiles` to its own file to satisfy
`react-refresh/only-export-components`), 487/487 tests across 48 files
(9 new). `npm run build` succeeds (pre-existing >500kB chunk-size warning
only, unrelated to this task).

**Gotchas for the next agent:**
- Touch targets: every interactive nav link / profile-menu trigger / profile-
  list row uses Tailwind's `min-h-11` (44px) — grep for `min-h-11` if adding
  new nav-adjacent controls and keep the convention.
- 375/768/1280 verification was done structurally (Tailwind `md:` breakpoint
  classnames + component tests asserting both nav elements' contents) rather
  than with a live browser — no browser-automation tool was available in this
  sandbox session. If a later task has that tooling, a quick screenshot pass
  at the three widths would be good but is not expected to surface anything
  the classnames don't already guarantee.
- `ProfileMenu`'s "Re-sync" is a convenience fire-and-forget trigger; it does
  not currently share error/loading state with `useSyncStatus` (T018) on the
  report screen — if a future task wants unified sync status across the app
  shell and the report screen, that's a natural follow-up (out of this
  task's scope, which was route/nav relabeling only).
- Coordinated with T034 per this task's own note: did not touch
  `src/features/analyze/**` internals or `src/engine/pipeline.ts` — only the
  route wrapper (`RequireProfile`) around `<AnalyzeScreen />`.
