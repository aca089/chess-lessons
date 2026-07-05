// Shared types for the motif classifier (T011). No React imports.

/**
 * The tactical motifs classifiable from a deep-pass best line, per
 * docs/reference/diagnosis-taxonomy.md's "Motif classification (leak 4)"
 * section. `material-capture` is the fallback for anything ambiguous or
 * unrecognized — the classifier is biased toward this over a wrong specific
 * label (see T011's context note).
 */
export type Motif =
  | 'mate-pattern'
  | 'back-rank'
  | 'fork'
  | 'pin-skewer'
  | 'discovered-attack'
  | 'trapped-piece'
  | 'material-capture'
