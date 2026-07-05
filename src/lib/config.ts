// App-wide tunable constants that aren't specific to one module.
// No React imports in this module (see AGENTS.md conventions).

/**
 * Cap on how many Rapid games are imported on initial backfill (T006).
 * Newest-first; import stops once this many rapid+chess games have been
 * queued for persistence, even if older archive months remain unfetched.
 */
export const INITIAL_IMPORT_GAME_CAP = 100
