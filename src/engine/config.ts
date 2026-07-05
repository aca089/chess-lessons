// Tunable constants for the analysis pipeline (ADR-0003). Kept in one module so
// movetime/threshold values are never scattered literals elsewhere.

/** Shallow-sweep movetime: fast enough to evaluate every position in a game. */
export const SHALLOW_MOVETIME_MS = 80

/** Deep-check movetime: applied only to flagged swing plies and their predecessor. */
export const DEEP_MOVETIME_MS = 500

/**
 * Win-probability drop (see src/lib/diagnosis/winprob.ts) that flags a ply for
 * the deep pass. Matches the taxonomy's "inaccuracy" grade (docs/reference/diagnosis-taxonomy.md).
 */
export const SWING_WINP_THRESHOLD = 10
