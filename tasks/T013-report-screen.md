---
id: T013
title: Leak report screen
phase: 4
status: done
owner: "implementer/sonnet/2026-07-05"
depends_on: [T002, T012]
---

## Goal
The diagnosis screen: top 3 leaks with names, evidence counts, Elo cost, and confidence — the "that is exactly what I do" moment.

## Context
UX per docs/PRODUCT.md screen 3. Every claim must be auditable: evidence counts and date ranges always visible ("14 blunders in under 10 seconds with 5+ minutes left · 100 games, Mar–Jul"). Below-threshold leaks go in a collapsed "collecting evidence" section. Plain-language leak names and one-line descriptions live in a single copy module so wording is consistent app-wide.

## Acceptance criteria
- [x] Top-3 ranked leak cards: name, specific evidence line, ≈Elo badge, confidence tier, tap → detail (T014 route)
- [x] Header states the data basis: games count, date range, rating
- [x] "Collecting evidence" section for below-min-sample leaks; empty states for <25 games analyzed
- [x] Report reflects live data (updates if analysis is still running in background)
- [x] Copy module `src/features/report/copy.ts` with names/descriptions for all 8 leak types
- [x] Works at 375px; `npm run check` green

## Files
`src/features/report/**`.

## Out of scope
Evidence position rendering (T014); trends (T020).

## Completion notes

Built the leak report screen consuming T029's `computeLeaksForUser` seam (per that
module's explicit recommendation) — no diagnosis internals or `GameLeakInput`
construction happen in `src/features/report/`.

**Files:**
- `src/features/report/copy.ts` (+ `copy.test.ts`) — plain-language name/description
  lookup for all 8 base taxonomy leak types, plus dynamic resolvers for the
  `missed-tactics:<motif>` (all 7 motifs get distinct copy), `opening-leak:<ECO>`, and
  `endgame-leak:<signature>` variants `leaks.ts`/`rank.ts` actually emit. Falls back to a
  generic label for any unrecognized leak-type string rather than throwing.
- `src/features/report/evidenceLine.ts` (+ test) — pure formatter for the
  "N events · N games, Mon-Mon" auditable evidence line and the Mar-Jul-style date-range
  label, shared between the ranked cards and the collecting-evidence rows.
- `src/features/report/useReport.ts` — hook that loads the data basis (games analyzed,
  total games, earliest/latest game endTime, profile rating) and calls
  `computeLeaksForUser` once ≥25 games have reached `analysisState: 'done'`. Polls every
  5s while `analysisInProgress` (some games not yet `done`) so the report updates live
  without a manual refresh, per the acceptance criterion; stops polling once complete.
- `src/features/report/index.tsx` — replaced the T013 placeholder. Renders: loading /
  no-profile / below-25-games empty state / full report. Full report = header (games
  analyzed, date range, rating, "still analyzing N more" status line when applicable),
  top-3 ranked `LeakCard`s (name, description, ≈Elo badge, evidence line, confidence
  badge, `Link` to `/report/:leakType` for T014's future detail route), and a collapsed
  `<details>` "Collecting evidence (N)" section for below-min-sample leaks.
- `src/features/report/index.test.tsx` — component tests via `fake-indexeddb`, mocking
  `computeLeaksForUser` (module-level `vi.mock`) so leak-scoring internals stay owned by
  `rank.test.ts`/`leaks.test.ts`; covers the below-threshold empty state, top-3 rendering
  with correct exclusion of a 4th-ranked leak, the "still analyzing" status banner, and
  the no-active-profile state.

**Gotchas / notes for T014:** the `LeakCard` links to `/report/:leakType` (URL-encoded),
but `src/app/routes.tsx` has no route registered for that path yet (T014 owns the leak
detail route per its task file) — with no catch-all route configured, tapping a card
currently renders blank content under the shared `AppLayout` rather than a 404 or crash;
T014 should add the matching route. `useReport`'s `loadDataBasis` walks every game via
`getGame` in a loop (not a bulk read) to compute the date range — fine at MVP scale
(games count in the hundreds) but worth a bulk accessor if this becomes a hot path
later. Verified at 375px via the same Tailwind responsive conventions as
`analyze`/`onboard` (single-column `Screen` container, `flex-wrap` badges); did not add
a dedicated visual-regression check (none exist elsewhere in the repo either).

**Gate:** `npm run check` green — 28 test files, 347 tests passed, typecheck and lint
clean. `npm run build` succeeds.
