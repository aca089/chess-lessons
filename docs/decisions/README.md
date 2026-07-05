# Architecture decision records

Append-only log of binding decisions. To reverse a decision, write a new ADR that names the one it supersedes and flag it for user review. Never edit an accepted ADR's decision retroactively.

## Index

| ID | Title | Status |
|---|---|---|
| [0001](0001-client-side-only-mvp.md) | Fully client-side MVP, no backend | accepted |
| [0002](0002-tech-stack.md) | Tech stack: Vite, React, TS, Tailwind, Dexie, Zustand | accepted |
| [0003](0003-stockfish-wasm-two-pass.md) | Stockfish WASM with two-pass analysis | accepted |
| [0004](0004-win-probability-error-model.md) | Win-probability error model over raw centipawns | accepted |
| [0005](0005-file-based-multi-agent-workflow.md) | File-based task workflow for multi-agent development | accepted |
| [0006](0006-scale-by-staying-static.md) | Scale by staying static; multi-user via per-browser isolation | accepted |
| [0007](0007-winp-forfeited-game-level-leak-scoring.md) | Win-probability-forfeited scoring for game-level leaks (#5, #6, #7) | proposed |

## Template

```markdown
# ADR-NNNN: <title>

- Status: proposed | accepted | superseded by ADR-XXXX
- Date: YYYY-MM-DD
- Author: <human or agent/model>

## Context
<the forces at play — why a decision is needed>

## Decision
<what we chose, stated as fact>

## Consequences
<what becomes easier, what becomes harder, what is now forbidden>
```
