# Agent guide

Canonical instructions for every coding agent working in this repo — Claude Code (any model), Codex, or others. `CLAUDE.md` imports this file; if you are reading both, this one wins. Keep this file the single source of truth for process; put product/technical content in `docs/`.

## What this project is

A fully client-side, mobile-responsive web app. Flow: user enters a Chess.com username → app fetches their Rapid games from the public API → analyzes every game in the browser with Stockfish WASM (two-pass: shallow sweep, deep check on eval swings) → diagnoses recurring weaknesses ("leaks") against a fixed taxonomy → renders a ranked report with evidence from the user's own games → generates drill positions from their actual mistakes. No backend, no auth, no server-side anything (see ADR-0001).

## Required reading before your first task

1. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — module boundaries and data model. Do not invent new top-level modules.
2. [docs/PLAN.md](docs/PLAN.md) — where your task sits in the sequence.
3. [docs/reference/chesscom-api.md](docs/reference/chesscom-api.md) and [docs/reference/diagnosis-taxonomy.md](docs/reference/diagnosis-taxonomy.md) — verified facts and specs. Implement against these; do not re-derive from memory.
4. [tasks/README.md](tasks/README.md) — task file format and lifecycle.
5. [implementation-notes.md](implementation-notes.md) — the Deviations log. Earlier entries may affect your task.

## Task workflow (multi-agent safe)

Work is defined only by task files in `tasks/`. Never do unscoped work.

1. **Pick**: open [tasks/TASKS.md](tasks/TASKS.md), choose a `todo` task whose `depends_on` entries are all `done`. Prefer the lowest ID unless directed otherwise.
2. **Claim**: in the task file frontmatter set `status: in-progress` and `owner: <agent-name>/<model>/<date>`, update your row in `TASKS.md`, and commit just that change immediately with message `T0xx: claim`. If the file already shows another owner, pick a different task — never steal a claim.
3. **Implement** to the acceptance criteria. Commit in small increments, every message prefixed `T0xx:`.
4. **Done means**: all acceptance criteria met, `npm run check` passes (typecheck + lint + tests), and any doc whose content your change invalidated is updated.
5. **Close**: set `status: done` in frontmatter, update `TASKS.md`, and append a `## Completion notes` section to the task file — what you built, files touched, anything surprising the next agent should know. Commit as `T0xx: done`.
6. **Edge case forces you off the plan?** Pick the conservative option, log it under Deviations in [implementation-notes.md](implementation-notes.md) (format in that file), and keep going. Never deviate silently, and never stop for something a logged conservative choice can absorb. The escalation boundary (when a deviation instead requires an ADR or blocking) is defined at the top of that file.
7. **Blocked?** Set `status: blocked`, append a note explaining exactly what is missing, update the board, and pick another task. Do not silently work around a blocker by violating an ADR.

Conflict avoidance: do not edit files that a task claimed by someone else lists in its `## Files` section. If two tasks genuinely need the same file, the later claimer coordinates by leaving a note in their task file and keeping edits minimal.

## Conventions

- TypeScript, strict mode. No `any` without a one-line justification comment.
- Pure logic lives in `src/lib/` and `src/engine/` — no React imports there, ever. UI lives in `src/features/`. This boundary is what makes the logic testable and the tasks parallelizable; treat violations as bugs.
- Every module in `src/lib/` and `src/engine/` gets colocated `*.test.ts` unit tests. UI component tests are optional in the MVP.
- Mobile-first: build at 375px width, verify at 768px and 1280px.
- All Chess.com network calls go through `src/lib/chesscom/` — one client, serial requests, proper User-Agent. Never fetch the API from anywhere else.
- Commit messages: `T0xx: <imperative summary>`. No task ID means no commit (docs-only fixes may use `docs: <summary>`).
- Do not add dependencies beyond those named in the task files or ADR-0002 without recording an ADR first.

## Decisions (ADRs)

Anything that constrains future work — a library choice, a data-model shape, a threshold in the diagnosis spec — gets an ADR in `docs/decisions/` (template in its README). ADRs are append-only: to reverse one, write a new ADR that supersedes it and flag it for user review in your completion notes. Never silently contradict an accepted ADR.

## Guardrails

- `docs/PRODUCT.md`, `docs/PLAN.md`, and `docs/reference/diagnosis-taxonomy.md` are planning artifacts owned by the user and the planning model. Implementation agents may fix factual errors but must not restructure them; propose changes via ADR instead.
- No backend, no auth, no accounts, no paid services, no analytics SDKs (ADR-0001).
- No secrets exist in this project and none should be introduced.
- Never commit `node_modules/`, `dist/`, or downloaded binaries.
- Work on `main` directly is allowed for now (single-trunk, small commits); if the user introduces branch rules later they will appear here.

## Commands

Defined by T001; once it lands: `npm install`, `npm run dev` (Vite dev server), `npm run check` (typecheck + lint + test, the definition-of-done gate), `npm test` (watch mode), `npm run build`.
