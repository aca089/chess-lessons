---
name: next-task
description: Pick, claim, and start the next available implementation task following the repo's multi-agent claim protocol. Use at the start of an implementation session, or when the user says "pick up the next task" / "keep going".
---

# Next task

1. Read `tasks/TASKS.md`. Candidates = tasks with status `todo` whose every `depends_on` entry is `done`. If the user named a task or phase, restrict to that; otherwise pick the lowest ID.
2. If there are no candidates, report what is blocking (which in-progress or blocked tasks gate the rest) and stop — do not invent work.
3. Open the task file and verify the frontmatter still says `todo` with no owner (the board can be stale; frontmatter wins). If claimed, pick the next candidate.
4. Claim it: set `status: in-progress` and `owner: claude/<model>/<today's date>` in the task frontmatter, update the board row, and commit only those two files with message `T0xx: claim`.
5. Read the task's Context links (specs, ADRs) and the Deviations section of `implementation-notes.md` before writing any code. Implement to the acceptance criteria, committing incrementally as `T0xx: <summary>`. Edge cases that force you off the plan: take the conservative option, log it in `implementation-notes.md`, keep going.
6. When acceptance criteria are met, run `/ship-check` to close out. If you cannot finish in this session, leave status `in-progress` with a short handoff note appended to the task file so the next session can resume.
