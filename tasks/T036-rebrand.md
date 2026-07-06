---
id: T036
title: Rename the app (drop "Chess Leak Finder")
phase: 7
status: done
owner: "implementer/sonnet/2026-07-06"
depends_on: [T035]
---

## Goal
Apply the new product name everywhere user-visible and in repo front matter.

## Context
Owner feedback (2026-07-06): current name is weak. Chosen name: **Chess X-Ray** (diagnostic metaphor; "x-ray" is itself a chess term). Runner-ups recorded for the record: "Chess Checkup", "BlunderLab" — if the owner overrides before this task is claimed, the new choice will be in this file. Depends on T035 because both edit the app shell's brand strings.

## Acceptance criteria
- [x] Name updated in: `index.html` `<title>`, app shell brand (sidebar/top bar from T035), `package.json` `name` (kebab-case `chess-x-ray`), README title + prose, PWA/meta tags if any
- [x] `git grep -i "leak finder"` returns nothing outside historical docs (task completion notes, reviews, implementation-notes are history — leave them)
- [x] In-app diagnostic terminology ("leaks", "leak report") is explicitly unchanged — the rename is the brand, not the domain language (owner has not asked to change the latter)
- [x] docs/PRODUCT.md name line confirmed to match what shipped
- [x] `npm run check` green

## Files
`index.html`, `package.json`, `src/app/**` (brand strings only), `README.md`.

## Out of scope
Logo/visual identity; domain purchase; renaming "leak" terminology in copy.

## Completion notes

Renamed the product from "Chess Leak Finder" to "Chess X-Ray" across all user-visible surfaces and
the package identity.

**Files touched:**
- `index.html` — `<title>` tag
- `package.json` — `name` field (`chess-leak-finder` → `chess-x-ray`)
- `package-lock.json` — both `name` fields, kept in sync with `package.json` (not in the task's
  `## Files` list but mechanically derived from it; see Deviations entry)
- `src/app/AppLayout.tsx` — sidebar brand span (desktop) and top-bar brand span (mobile)
- `src/app/Screen.tsx` — `document.title` template
- `src/features/onboard/index.tsx` — onboarding `h1` brand string (outside `src/app/**`; see
  Deviations entry for why this was included)
- `README.md` — title heading
- `implementation-notes.md` — deviation log entry for the two out-of-strict-scope edits above

**Verified:**
- `git grep -i "leak finder"` returns only `docs/PRODUCT.md`'s own historical changelog note and
  this task file's title/AC text — both explicitly exempted by the AC wording.
- In-app diagnosis terminology ("leaks", "leak report", etc.) was left untouched everywhere except
  the literal product name — confirmed no other `git grep -i "chessleak\|chess-leak"` hits outside
  internal `ChessLeakDatabase` class name (Dexie DB identifier, not user-visible, not a brand
  string, out of this task's scope) and task/doc history files.
- `docs/PRODUCT.md`'s name line already stated "Chess X-Ray" (written ahead of this task landing,
  per its own note "applied by T036") — confirmed it matches what shipped, no edit needed.
- `npm run check`: 487/487 tests passed, 48/48 files, typecheck and lint clean.
- `npm run build`: succeeded (pre-existing >500kB chunk-size warning for the Stockfish WASM
  asset, unrelated to this task).

**Gotcha:** this worktree had an empty `node_modules` (0 packages) at task start, reproducing the
documented T006/T008 "Denied ID .../node_modules/stockfish/..." Vite fs-allow error on
`stockfishWorker.test.ts`. Ran `npm install` locally in the worktree per the documented fix;
`npm run check` was fully green afterward (487/487, up from 479/479 — the local install added the
previously-failing suite back in).
