---
id: T002
title: App shell, routing, responsive layout
phase: 0
status: done
owner: implementer/sonnet/2026-07-04
depends_on: [T001]
---

## Goal
Mobile-first app shell with client-side routing between the four screens so feature tasks each land into an existing slot.

## Context
Screens per docs/PRODUCT.md: onboard (`/`), analyze (`/analyze`), report (`/report`), drills (`/drills`). Use react-router. Placeholder content per screen is fine.

## Acceptance criteria
- [x] Routes for the four screens render placeholder components from `src/features/<screen>/`
- [x] Layout: single column at 375px; max-width container centered at ≥768px; bottom tab bar on mobile, top nav on desktop
- [x] A shared `<Screen>` layout component handles safe-area padding and page titles
- [x] Zustand store scaffold in `src/app/store.ts` with a `username` slice
- [x] `npm run check` green

## Files
`src/app/**`, `src/features/*/index.tsx` placeholders.

## Out of scope
Real screen content; any data fetching.

## Completion notes

Built with `react-router-dom` (data router API, `createBrowserRouter`) and `zustand`,
both added as dependencies per this task's direction (react-router) and ADR-0002
(zustand was already sanctioned but not yet installed).

Files added:
- `src/app/store.ts` — Zustand store with `username: string | null` + `setUsername`,
  typed as `AppState` so later slices (analysis progress, etc.) can extend it.
- `src/app/Screen.tsx` — shared per-screen wrapper: sets `document.title`, applies
  safe-area-aware padding (`env(safe-area-inset-*)`) and the responsive content
  container (`max-w-screen-md`, centered).
- `src/app/AppLayout.tsx` — route layout (`<Outlet/>`): hidden top nav shown at
  `md:` breakpoint (≥768px), fixed bottom tab bar shown below it (mobile), same
  four nav items in both, active link highlighted via `NavLink`'s `isActive`.
- `src/app/routes.tsx` — `createBrowserRouter` with the four routes (`/`,
  `/analyze`, `/report`, `/drills`) all nested under `AppLayout`.
- `src/app/index.ts` — barrel export (`router`, `useAppStore`, `Screen`, `AppLayout`).
- `src/features/{onboard,analyze,report,drills}/index.tsx` — replaced the
  placeholder `index.ts` (empty export) with `index.tsx` default-export
  components, each wrapped in `<Screen>` with a one-line placeholder body per
  the "out of scope: real screen content" note.
- `src/App.tsx` — now just `<RouterProvider router={router} />`.

Gotcha (Windows-specific, logged in implementation-notes.md too): importing
the barrel `./app` from `src/App.tsx` triggers TS1149 (case-only filename
collision) on Windows/macOS case-insensitive filesystems, because `App.tsx`
and the `app/` directory differ only in case. Fixed by having `App.tsx` import
directly from `./app/routes` instead of the barrel. The barrel itself
(`src/app/index.ts`) is unaffected and other files can still `import ... from
'../app'` safely — only same-directory imports of a differently-cased sibling
trip this.

Verified `npm run typecheck`, `npm run lint`, `npm run test:run` (via
`npm run check`) and `npm run build` all pass. Did not add component tests
(optional per AGENTS.md for UI in the MVP).
