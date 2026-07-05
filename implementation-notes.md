# Implementation notes

Running log kept by implementation agents. Read the Deviations section before starting any task — earlier entries may affect yours. Append-only; never rewrite or delete earlier entries.

## The deviation rule

If an edge case forces you off the plan or spec: **pick the conservative option, log it below, and keep going.** Conservative means the choice that is easiest to reverse, closest to the documented behavior, and least likely to mislead the user (e.g. skip-and-count rather than guess; fallback label rather than wrong specific label; smaller scope rather than invented scope).

Escalation boundary — a deviation is NOT enough when the edge case:
- contradicts an accepted ADR or changes a threshold in `docs/reference/diagnosis-taxonomy.md` → write a proposed ADR (`/record-decision`) and flag for user review;
- makes an acceptance criterion unmeetable → set the task to `blocked` per AGENTS.md.
Everything smaller: log it here and continue.

## Entry format

```markdown
### YYYY-MM-DD · T0xx · <agent>/<model>
- **Expected:** what the plan/spec assumed
- **Found:** the edge case that broke the assumption
- **Did:** the conservative choice taken (and why it's the conservative one)
- **Follow-up:** none | "revisit when …" | link to proposed ADR
```

---

## Deviations

_(none yet)_

## Gotchas and environment notes

Non-deviation observations worth sharing across agents and vendors — flaky tooling, API quirks not yet in the reference docs, Windows-specific issues. Same append-only rule.

### 2026-07-04 · T002 · implementer/sonnet

On Windows (and macOS, both case-insensitive filesystems), `src/App.tsx` importing
the barrel `./app` (resolving to `src/app/index.ts`) triggers `tsc` error TS1149
("File name differs from already included file name only in casing") because
`App.tsx` and the `app/` directory collide case-insensitively. Fix: same-directory
imports that would otherwise resolve through a differently-cased sibling should
import the specific file directly (e.g. `./app/routes`) instead of the barrel.
Imports of `../app` (the barrel) from *other* directories are unaffected.
