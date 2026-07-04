@AGENTS.md

## Claude-specific notes

- Model roles: planning and doc restructuring happen in Fable/Opus sessions with the user; implementation sessions default to Sonnet. If you are an implementation session, stay inside the task workflow defined in AGENTS.md.
- Skills available in this repo (invoke as slash commands): `/next-task` (pick and claim the next available task), `/record-decision` (write an ADR), `/ship-check` (run the definition-of-done gate and close out a task).
- When spawning subagents, give each exactly one task file as its scope and include the claim protocol in its prompt. Subagents must not claim additional tasks.
