---
name: record-decision
description: Write an architecture decision record (ADR) in docs/decisions. Use when making a choice that constrains future work — a new dependency, a data-model change, a threshold change in the diagnosis spec, or anything that contradicts an existing ADR.
---

# Record decision

1. Read `docs/decisions/README.md` for the template and the index; skim existing ADRs to confirm this decision isn't already covered or contradicted.
2. Next free ID, filename `NNNN-short-slug.md`, following the template exactly: Status / Date / Author (identify yourself as agent + model), Context (the forces — why a decision is needed now), Decision (stated as fact), Consequences (what gets easier, harder, forbidden).
3. If this supersedes an existing ADR: set the old one's status line to `superseded by ADR-NNNN` (the only permitted edit to an accepted ADR) and say so in the new ADR. Superseding ADRs and any threshold change to `docs/reference/diagnosis-taxonomy.md` start as `Status: proposed` and must be flagged for user review — say so clearly in your final message and in your task's completion notes.
4. Add the row to the index table in `docs/decisions/README.md`.
5. Commit the ADR with the current task's prefix (`T0xx: ADR-NNNN <title>`), or `docs: ADR-NNNN <title>` if no task is active.
