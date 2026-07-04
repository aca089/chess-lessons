---
id: T001
title: Project scaffold and tooling
phase: 0
status: in-progress
owner: "implementer/sonnet/2026-07-04"
depends_on: []
---

## Goal
Stand up the Vite + React + TypeScript project with the full quality gate so every later task has a green baseline.

## Context
Stack is fixed by ADR-0002. Directory layout is fixed by docs/ARCHITECTURE.md — create the folder skeleton (`src/app`, `src/features`, `src/lib`, `src/engine`, `src/test`) with placeholder `index.ts` files so the boundaries exist from day one.

## Acceptance criteria
- [ ] `npm create vite` baseline with React 18 + TS strict (`strict: true`, `noUncheckedIndexedAccess: true`)
- [ ] Tailwind configured; a trivial styled element proves it works
- [ ] ESLint (typescript-eslint) + Vitest configured; one passing sample test in `src/lib/`
- [ ] `npm run check` runs typecheck + lint + tests and exits nonzero on any failure
- [ ] `npm run dev` and `npm run build` both work
- [ ] Directory skeleton from ARCHITECTURE.md exists; README commands section still accurate

## Files
Repo root configs, `src/**` skeleton.

## Out of scope
Any real feature code; routing (T002); dependencies beyond ADR-0002.
