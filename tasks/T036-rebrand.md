---
id: T036
title: Rename the app (drop "Chess Leak Finder")
phase: 7
status: in-progress
owner: "implementer/sonnet/2026-07-06"
depends_on: [T035]
---

## Goal
Apply the new product name everywhere user-visible and in repo front matter.

## Context
Owner feedback (2026-07-06): current name is weak. Chosen name: **Chess X-Ray** (diagnostic metaphor; "x-ray" is itself a chess term). Runner-ups recorded for the record: "Chess Checkup", "BlunderLab" — if the owner overrides before this task is claimed, the new choice will be in this file. Depends on T035 because both edit the app shell's brand strings.

## Acceptance criteria
- [ ] Name updated in: `index.html` `<title>`, app shell brand (sidebar/top bar from T035), `package.json` `name` (kebab-case `chess-x-ray`), README title + prose, PWA/meta tags if any
- [ ] `git grep -i "leak finder"` returns nothing outside historical docs (task completion notes, reviews, implementation-notes are history — leave them)
- [ ] In-app diagnostic terminology ("leaks", "leak report") is explicitly unchanged — the rename is the brand, not the domain language (owner has not asked to change the latter)
- [ ] docs/PRODUCT.md name line confirmed to match what shipped
- [ ] `npm run check` green

## Files
`index.html`, `package.json`, `src/app/**` (brand strings only), `README.md`.

## Out of scope
Logo/visual identity; domain purchase; renaming "leak" terminology in copy.
