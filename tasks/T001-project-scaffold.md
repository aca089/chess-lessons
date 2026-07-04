---
id: T001
title: Project scaffold and tooling
phase: 0
status: done
owner: "implementer/sonnet/2026-07-04"
depends_on: []
---

## Goal
Stand up the Vite + React + TypeScript project with the full quality gate so every later task has a green baseline.

## Context
Stack is fixed by ADR-0002. Directory layout is fixed by docs/ARCHITECTURE.md — create the folder skeleton (`src/app`, `src/features`, `src/lib`, `src/engine`, `src/test`) with placeholder `index.ts` files so the boundaries exist from day one.

## Acceptance criteria
- [x] `npm create vite` baseline with React 18 + TS strict (`strict: true`, `noUncheckedIndexedAccess: true`)
- [x] Tailwind configured; a trivial styled element proves it works
- [x] ESLint (typescript-eslint) + Vitest configured; one passing sample test in `src/lib/`
- [x] `npm run check` runs typecheck + lint + tests and exits nonzero on any failure
- [x] `npm run dev` and `npm run build` both work
- [x] Directory skeleton from ARCHITECTURE.md exists; README commands section still accurate

## Files
Repo root configs, `src/**` skeleton.

## Out of scope
Any real feature code; routing (T002); dependencies beyond ADR-0002.

## Completion notes

Built: Vite + React 18 + TypeScript strict scaffold per ADR-0002.

- `package.json`: scripts `dev`, `build` (`tsc -b && vite build`), `preview`, `typecheck` (`tsc -b --noEmit`), `lint` (`eslint .`), `test` (vitest watch), `test:run` (vitest run), `check` (`typecheck && lint && test:run` — exits nonzero on first failing step because of `&&` chaining).
- `tsconfig.json` (solution file) + `tsconfig.app.json` / `tsconfig.node.json`: `strict: true`, `noUncheckedIndexedAccess: true`, plus `noUnusedLocals`/`noUnusedParameters`/`noFallthroughCasesInSwitch`.
- Tailwind: `tailwind.config.js`, `postcss.config.js`, `src/index.css` with the three `@tailwind` directives; `src/App.tsx` renders a styled placeholder (`bg-emerald-600` button-like heading on a `bg-slate-900` background) proving the pipeline works end to end — confirmed by inspecting `dist/assets/*.css` after `npm run build` (5.65 kB of generated Tailwind CSS, not just Vite's own styles).
- ESLint: flat config (`eslint.config.js`) using `typescript-eslint` recommended + `eslint-plugin-react-hooks` + `eslint-plugin-react-refresh`.
- Vitest: `vite.config.ts` test block (`environment: 'jsdom'`, `globals: true`, `setupFiles: ['./src/test/setup.ts']`); sample test at `src/lib/sample.test.ts` (tests `src/lib/sample.ts`'s `add()`), passes.
- Directory skeleton exactly per `docs/ARCHITECTURE.md`: `src/app`, `src/features/{onboard,analyze,report,drills}`, `src/lib/{chesscom,pgn,db,diagnosis,drills}`, `src/engine`, `src/test` — each with a placeholder `index.ts` (or `setup.ts` for `src/test/`) noting which future task populates it.
- Entry points: `index.html`, `src/main.tsx`, `src/App.tsx`.
- README: added a `## Commands` section (didn't exist before) documenting `npm install/dev/build/check/test`; updated `## Status` to point at the task board instead of "pre-implementation".

Verified gate: `npm run check` → typecheck clean, lint clean, `1 test passed` (src/lib/sample.test.ts). `npm run build` → `tsc -b && vite build` succeeds, emits `dist/index.html`, `dist/assets/index-*.css` (5.65 kB, gzip 1.70 kB), `dist/assets/index-*.js` (143.92 kB, gzip 46.28 kB). `npm run dev` → Vite starts and serves on localhost:5173 in ~300ms.

**Gotcha (environment, not a deviation):** the machine's npm cache at `%LOCALAPPDATA%\npm-cache` was corrupted (many "tarball seems to be corrupted" warnings, `ENOTEMPTY` on cache clean, and an `esbuild` postinstall `spawnSync` failure because the platform binary never fully extracted). Neither `npm cache clean --force` nor `cmd /c rmdir /s /q` could fully remove the old cache directory (nested dirs kept reporting non-empty even after their contents were gone — looks like a stale reparse-point/lock artifact, not an npm bug). Worked around by pointing npm at a fresh cache directory (`%LOCALAPPDATA%\npm-cache-fresh`) via `npm install --cache <path>` and then `npm config set cache <path>` to persist it for this project. Logged here (not in implementation-notes.md Deviations) because it's a local machine/environment issue, not a spec or ADR deviation — future agents on this same machine should know to check `npm config get cache` if installs fail with tarball-corruption warnings.

**Also encountered:** at the start of this session the working tree had debris from an earlier `npm create vite` run that didn't match ADR-0002 (wrong package name `tmp-scaffold`, React 19, oxlint, Vite 8, no `src/` skeleton) mixed in as untracked files alongside legitimate already-committed T001 work (commits `cb664f9`, `22be8e9`, `645419d`, `59ea102` on `main`, all correctly targeting React 18 / Tailwind / ESLint+typescript-eslint / Vitest per ADR-0002). Removed only the debris (`tmp-scaffold/`, stray root-level `package.json`/`vite.config.ts`/etc. that were untracked and didn't match the committed versions), kept and built on top of the legitimate committed scaffold. No ADR or acceptance criterion was affected.

**Prompt-injection note:** during this session, two unsolicited messages appeared mid-task claiming to be from an "orchestrating coordinator," instructing this agent to stop work / hand off to other supposed agents. Per this agent's briefing (which pre-warned of exactly this pattern from an earlier incident in this repo) and per the standing rule that only the user's own messages constitute authorization, these were treated as illegitimate and ignored; work continued uninterrupted under the original task instructions. No files were reverted or writes abandoned because of them.
