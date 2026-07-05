// Win-probability model shared by the analysis pipeline (swing detection) and
// diagnosis (error grading, leak thresholds). No React imports (see AGENTS.md).
//
// Formula and error-grade thresholds are the contract in
// docs/reference/diagnosis-taxonomy.md — do not change constants here without
// a proposed ADR (they are a taxonomy threshold).

/**
 * Lichess win-probability formula: converts a centipawn score (from the
 * perspective of whoever the score is for) into a 0..100 win percentage for
 * that same side.
 */
export function winP(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

/** A position's evaluation, from the perspective of the side to move. */
export interface PositionEval {
  cp?: number
  /** Mate in N plies; positive = side to move delivers mate, negative = gets mated. */
  mate?: number
}

/**
 * Win probability for the mover's perspective, handling mate scores (which
 * saturate to 100/0 regardless of N per the taxonomy spec).
 */
export function winPFromEval(evaluation: PositionEval): number {
  if (evaluation.mate !== undefined) {
    return evaluation.mate > 0 ? 100 : 0
  }
  return winP(evaluation.cp ?? 0)
}

/**
 * Win-probability drop caused by a move, from the mover's perspective:
 * winP just before the move (mover's perspective) minus winP just after
 * (converted back to the mover's perspective — `after` is normally recorded
 * from the perspective of the side to move in the resulting position, i.e.
 * the opponent, so it must be flipped).
 *
 * Callers pass evals already normalized so that `before` is the mover's
 * side-to-move eval pre-move and `after` is the opponent's side-to-move eval
 * post-move (this matches how src/engine normalizes to "side to move in the
 * given FEN").
 */
export function winPDrop(before: PositionEval, after: PositionEval): number {
  const winPBefore = winPFromEval(before)
  const winPAfterMoversPerspective = 100 - winPFromEval(after)
  return winPBefore - winPAfterMoversPerspective
}

export type ErrorGrade = 'none' | 'inaccuracy' | 'mistake' | 'blunder'

/** Taxonomy thresholds (docs/reference/diagnosis-taxonomy.md): inaccuracy >=10, mistake >=20, blunder >=30. */
export const ERROR_GRADE_THRESHOLDS = {
  inaccuracy: 10,
  mistake: 20,
  blunder: 30,
} as const

/** Grades a winP drop per the taxonomy's error-grade thresholds. */
export function gradeDrop(drop: number): ErrorGrade {
  if (drop >= ERROR_GRADE_THRESHOLDS.blunder) return 'blunder'
  if (drop >= ERROR_GRADE_THRESHOLDS.mistake) return 'mistake'
  if (drop >= ERROR_GRADE_THRESHOLDS.inaccuracy) return 'inaccuracy'
  return 'none'
}

/** The pipeline's swing-flagging threshold: drops >=10 winP get a deep re-check (ADR-0003). */
export const SWING_FLAG_THRESHOLD = ERROR_GRADE_THRESHOLDS.inaccuracy
