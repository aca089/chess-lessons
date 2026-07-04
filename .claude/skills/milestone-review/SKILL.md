---
name: milestone-review
description: Run the milestone review gate. Use when a milestone (M1, M2, M3) looks complete — all its phases' tasks done — or when the user asks for a milestone review. Spawns the Fable-pinned milestone-reviewer agent and relays its verdict.
---

# Milestone review

1. Determine which milestone: from the user's argument, or infer from `tasks/TASKS.md` (the highest milestone whose phases per `docs/PLAN.md` are all `done`). If any of the milestone's tasks are not done, report which and stop — the review gate only runs on complete milestones.
2. Spawn the `milestone-reviewer` agent with the milestone ID and a one-line note of anything unusual this session knows (e.g. "T008 timing came in above budget"). Do not paraphrase the review procedure — the agent definition owns it.
3. Relay the agent's verdict and findings to the user verbatim in substance: verdict, findings by severity, follow-up task IDs, decisions needed. Do not soften a needs-work verdict.
4. If the verdict is needs-work: the next phase is gated — implementation sessions should claim only the review's follow-up tasks until they land. If approved-with-follow-ups: follow-ups enter the normal board flow alongside the next phase.
