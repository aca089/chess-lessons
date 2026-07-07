// Library integrity suite (T039 AC): every curated position is legal, every solution move is
// legal in sequence, and — for the six tactic categories — the first solution move wins material
// (>=2 pts, the same gate `materialSwing`/leak #4 uses) or mates, using the exact same checkers
// T011's motif classifier (classifyMotif) and T038's explanation module (materialSwing,
// isHangingPieceCapture, applyLine) already rely on.
import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { applyLine } from '../../diagnosis/motifs/board'
import { materialSwing } from '../../diagnosis/leaks'
import { LIBRARY_CATEGORIES, LIBRARY_POSITIONS, TACTIC_CATEGORIES, type LibraryPosition } from './positions'

const MIN_TACTIC_MATERIAL_SWING = 2

function byCategory(category: string): LibraryPosition[] {
  return LIBRARY_POSITIONS.filter((p) => p.category === category)
}

describe('library integrity', () => {
  it('has at least 8 positions per category and at least 64 total', () => {
    for (const category of LIBRARY_CATEGORIES) {
      expect(byCategory(category).length).toBeGreaterThanOrEqual(8)
    }
    expect(LIBRARY_POSITIONS.length).toBeGreaterThanOrEqual(64)
  })

  it('has unique ids across the whole library', () => {
    const ids = LIBRARY_POSITIONS.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it.each(LIBRARY_POSITIONS)('$id ($category): fen is a legal chess.js position', (position) => {
    expect(() => new Chess(position.fen)).not.toThrow()
  })

  it.each(LIBRARY_POSITIONS)('$id ($category): solution line is legal move-by-move', (position) => {
    const applied = applyLine(position.fen, position.solutionLine)
    expect(applied.fullyApplied).toBe(true)
  })

  it.each(LIBRARY_POSITIONS.filter((p) => TACTIC_CATEGORIES.includes(p.category)))(
    '$id ($category): first solution move wins material (>=2 pts) or mates',
    (position) => {
      const applied = applyLine(position.fen, position.solutionLine)
      const swing = materialSwing(position.fen, position.solutionLine)
      expect(applied.endsInMate || swing >= MIN_TACTIC_MATERIAL_SWING).toBe(true)
    },
  )

  it('every position has a non-empty theme', () => {
    for (const position of LIBRARY_POSITIONS) {
      expect(position.theme.length).toBeGreaterThan(0)
    }
  })
})
