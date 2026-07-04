# Task system

Work is defined only by the task files in this directory. The lifecycle and claim protocol live in [AGENTS.md](../AGENTS.md) — that is the authoritative process doc; this file covers format.

## File format

Filename: `T0NN-short-slug.md`. Frontmatter:

```yaml
---
id: T007
title: Stockfish WASM engine worker
phase: 2
status: todo        # todo | in-progress | blocked | done
owner: ""           # "<agent-name>/<model>/<YYYY-MM-DD>" when claimed
depends_on: [T001]  # task IDs that must be done first
---
```

Body sections: `## Goal` (one sentence), `## Context` (what the implementer must know; links to specs), `## Acceptance criteria` (checkboxes — the definition of done), `## Files` (paths this task owns; used for conflict avoidance), `## Out of scope` (explicit non-goals). On completion, append `## Completion notes`.

## Rules of thumb

- Acceptance criteria are the contract; if you think one is wrong, block the task and say why rather than reinterpreting it.
- The `## Files` list is a soft lock: don't edit paths owned by someone else's in-progress task.
- Keep [TASKS.md](TASKS.md) in sync with frontmatter — the board is the at-a-glance truth, the frontmatter is the merge-conflict-protected truth.
- New tasks: next free ID, same format, add a board row, reference the plan phase. Splitting a too-big task into `T0NNa`/`T0NNb` is fine.
