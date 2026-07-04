---
name: ship-check
description: Run the definition-of-done gate and close out the current task — checks, acceptance criteria audit, completion notes, board update. Use when a task's implementation looks finished, before marking it done.
---

# Ship check

1. Run `npm run check` (typecheck + lint + tests) and `npm run build`. Any failure: fix it before proceeding — never mark done with a red gate. Report actual output, not "should pass".
2. Audit the task's acceptance criteria one by one against the code. Check each box in the task file only if genuinely met; if any criterion is unmet, either finish it or explain why and leave the task in-progress.
3. If the task touches UI: verify at 375px width (dev server + preview or browser), and note what you actually observed.
4. Append `## Completion notes` to the task file: what was built, files touched, gotchas for the next agent, and any measurements the task asked for. Cross-check: every deviation you made is logged in `implementation-notes.md` (log any you missed now) and referenced from the completion notes.
5. Set frontmatter `status: done`, clear nothing else; update the row in `tasks/TASKS.md`. If docs were invalidated by the change (README commands, ARCHITECTURE facts), fix them now.
6. Commit as `T0xx: done`. In your final message, summarize what shipped and name any newly unblocked tasks from the board.
