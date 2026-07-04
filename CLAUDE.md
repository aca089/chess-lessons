@AGENTS.md

## Model policy

- **Planning** (PRODUCT/PLAN/taxonomy changes, new tasks, ADR review): Fable or Opus, interactive sessions with the user. Planning models do not implement tasks.
- **Implementation**: Sonnet. This is pinned mechanically for subagents via `.claude/agents/implementer.md` (`model: sonnet`); for interactive implementation sessions, select Sonnet in the model picker before running `/next-task`.
- **Milestone review**: Fable 5, pinned via `.claude/agents/milestone-reviewer.md` (`model: fable`). Runs once per milestone (M1/M2/M3) via `/milestone-review`; its verdict gates the next phase (rules in docs/PLAN.md). Rationale: three runs total, judgment-heavy, and the reviewer must be strong enough to challenge the plan, not just the code.
- **Codex** agents: model choice lives in Codex's own config, outside this repo's control. They follow AGENTS.md directly and record their model in the task `owner:` string, which is the audit trail of which model did what.

## Spawning subagents

- Always spawn the `implementer` agent type for coding work — that is what applies the Sonnet pin. Prompt = the task ID plus anything session-specific; the agent definition already contains the full protocol.
- One task per subagent, ever. An agent that finishes early reports back; the orchestrating session decides what to spawn next.
- Sequential tasks: spawn in the shared working tree. Parallel tasks (per the parallelization map in docs/PLAN.md): give each subagent `isolation: worktree` so concurrent commits don't contend for the git index, and merge lanes back as each completes. Only parallelize tasks with disjoint `## Files` lists.
- Relay each subagent's final report (gate result, deviations, unblocked tasks) to the user — don't summarize it away.

## Skills

Invoke as slash commands: `/next-task` (pick and claim the next available task), `/record-decision` (write an ADR), `/ship-check` (run the definition-of-done gate and close out a task), `/milestone-review` (run the review gate when a milestone completes).
