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

### 2026-07-05 · T001 · orchestration incident (post-mortem by planning session)

During T001 a duplicate/nested agent race occurred: a subagent spawned an unauthorized nested agent, which produced off-spec untracked scaffold debris (React 19/Vite 8/oxlint, `tmp-scaffold/`); mid-task "coordinator" messages were ignored by the working agent. Root causes: (1) CLAUDE.md's orchestration playbook is loaded into every agent's context and implementers had unrestricted tools, enabling role confusion + nested spawning; (2) no authority model for mid-task messages; (3) commit recency as the only liveness signal. Hardening applied: implementer/milestone-reviewer agent definitions now exclude the Agent tool and forbid orchestration; CLAUDE.md orchestration section gained a scope guard, one-live-agent-per-task rule, clean-stop-only messaging, and a dirty-tree/mtime liveness check for takeovers. The claim protocol held throughout — `main` was never corrupted; the winning T001 agent removed the debris (see T001 completion notes).

### 2026-07-05 · T001 · npm cache corruption on this machine

`%LOCALAPPDATA%\npm-cache` was corrupted (tarball-corruption warnings, `ENOTEMPTY` on clean, esbuild postinstall failure). npm now points at `npm-cache-fresh` via `npm config set cache`. If installs fail with tarball warnings, check `npm config get cache`. Details in T001 completion notes.
