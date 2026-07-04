# ADR-0005: File-based task workflow for multi-agent development

- Status: accepted
- Date: 2026-07-04
- Author: Atul + Fable 5 (planning)

## Context

Implementation will be performed by long-running agents from different vendors (Claude Code with Sonnet, Codex), potentially concurrently, across many sessions. Coordination state must survive session restarts, be readable by any tool, and not depend on any one vendor's task system.

## Decision

All coordination lives in the repo as plain markdown: task files in `tasks/` with YAML frontmatter (`id`, `status`, `owner`, `depends_on`), a board in `tasks/TASKS.md`, process rules in `AGENTS.md` (imported by `CLAUDE.md`), and binding decisions as ADRs. Claiming a task = committing a frontmatter change, which makes git the lock arbiter: a claim conflict surfaces as a merge conflict, never as silent duplicate work. Single trunk (`main`), small commits prefixed with the task ID.

## Consequences

Any agent can cold-start from the repo alone; no external tracker is authoritative. The cost is manual board upkeep, accepted at this repo size. Planning artifacts (PRODUCT.md, PLAN.md, taxonomy spec) are guarded: implementation agents propose changes via ADR rather than editing, which keeps a clean boundary between the planning model's output and implementation drift.
