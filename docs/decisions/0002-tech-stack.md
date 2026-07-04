# ADR-0002: Tech stack

- Status: accepted
- Date: 2026-07-04
- Author: Atul + Fable 5 (planning)

## Context

Implementation will be done by multiple coding agents (Claude Sonnet, Codex) working semi-independently. The stack should maximize agent familiarity (deep training-data coverage), minimize configuration novelty, and keep pure logic separable from UI.

## Decision

- Build: **Vite** + **React 18** + **TypeScript strict**
- Styling: **Tailwind CSS** (mobile-first)
- App state: **Zustand**; persistence: **Dexie** (IndexedDB)
- Chess logic: **chess.js** (legality, SAN, FEN, PGN traversal); board UI: **react-chessboard**
- Engine: **stockfish** npm package (WASM; single-thread fallback, multi-thread when `crossOriginIsolated`)
- Tests: **Vitest** + Testing Library; gate command `npm run check` = typecheck + lint (ESLint) + tests

## Consequences

These are the only sanctioned dependencies; anything further needs an ADR. Boring, mainstream choices mean agents rarely hallucinate APIs. No meta-framework (Next etc.) — there is no server (ADR-0001), so an SPA is sufficient and simpler.
