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

## Orchestration — running the whole board unattended

**Scope guard: this section applies only to top-level sessions explicitly told to drive the board (e.g. via the native `/goal` command or the watchdog schedule). Spawned subagents are never orchestrators — if you are an `implementer` or `milestone-reviewer`, this section does not apply to you and spawning agents is a malfunction.**

When a session is told to drive the board to completion, it is the orchestrator. Orchestrators do not implement tasks themselves — all coding happens in `implementer` subagents. The loop:

0. **Stand-down check** (matters for scheduled/watchdog runs): another orchestrator or agent is likely active if `git log` shows commits from the last 30 minutes that this session didn't make, **or** the working tree is dirty with files modified in the last 30 minutes (check mtimes — an agent mid-npm-fight can go long stretches without committing). Either signal → report and stop instead of double-claiming. Takeover of an `in-progress` task requires both: no commits for over 2 hours AND no working-tree file activity for over 2 hours. Then reset it to `todo`, note the takeover in `implementation-notes.md`, and re-dispatch it.
1. Read `tasks/TASKS.md`, `docs/PLAN.md`, and the Deviations section of `implementation-notes.md` to establish state. This makes an interrupted run resumable — just re-read and continue.
2. Compute the next wave: every `todo` task whose `depends_on` are all `done`. Tasks may run in parallel only if their `## Files` lists are disjoint.
3. Spawn one `implementer` subagent per task (prompt = the task ID). Single task → shared tree. Parallel wave → `isolation: worktree` per agent; merge each lane back to `main` as it completes. Board/frontmatter merge conflicts are line-local: resolve by keeping every row's true status.
4. Process reports: `done` → continue. `blocked` → log it, work around it with other tasks. Failed gate or claim conflict → investigate the cause yourself before respawning; never respawn the same task blindly more than once.
5. When all tasks of a milestone's phases are done, run `/milestone-review` before starting the next phase, and obey the verdict (rules in docs/PLAN.md).
6. Stop when: the board is complete and the final milestone review is approved (report: verdicts, deviations, anything shipped), or nothing is claimable (report exactly what is blocked and which decisions the user must make — do not invent work). Never declare completion while `npm run check` is red on `main`.

Orchestrator conduct (learned from the T001 incident, 2026-07-05):

- **One live agent per task ID, ever.** Track what you spawned; before dispatching a task, confirm no agent is already working it (claim commit without a done commit + recent activity = alive). If an agent seems dead, follow the takeover rule in step 0 — never spawn a second agent for the same task "just in case".
- **Authority lives in committed state** (task frontmatter, the board), not in chat. Send a running agent at most one kind of mid-task message: a clean-stop request. Never send scope changes, and never brief any agent to distrust or ignore coordination messages — an uncallable agent is how races persist.
- Coding work is spawned only as the `implementer` agent type — never `general-purpose` or ad-hoc prompts, which bypass the protocol and the model pin.
