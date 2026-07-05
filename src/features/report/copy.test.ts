import { describe, expect, it } from 'vitest'
import { copyForLeakType } from './copy'
import type { Motif } from '../../lib/diagnosis/motifs/types'

const ALL_MOTIFS: Motif[] = [
  'mate-pattern',
  'back-rank',
  'fork',
  'pin-skewer',
  'discovered-attack',
  'trapped-piece',
  'material-capture',
]

describe('copyForLeakType', () => {
  it('covers all 8 base taxonomy leak types with non-empty name and description', () => {
    const baseTypes = [
      'fast-move-blunders',
      'time-pressure-errors',
      'hanging-pieces',
      'missed-tactics:material-capture',
      'conversion-failure',
      'opening-leak:B00',
      'endgame-leak:R-ending',
      'tilt',
    ]
    for (const leakType of baseTypes) {
      const copy = copyForLeakType(leakType)
      expect(copy.name.length).toBeGreaterThan(0)
      expect(copy.description.length).toBeGreaterThan(0)
    }
  })

  it('produces distinct, motif-specific copy for every leak-4 motif', () => {
    const names = ALL_MOTIFS.map((motif) => copyForLeakType(`missed-tactics:${motif}`).name)
    expect(new Set(names).size).toBe(ALL_MOTIFS.length)
  })

  it('labels opening-leak by ECO family', () => {
    const copy = copyForLeakType('opening-leak:C20')
    expect(copy.name).toContain('C20')
  })

  it('labels endgame-leak by material signature with a friendly label', () => {
    expect(copyForLeakType('endgame-leak:pawn-ending').name).toContain('pawn endings')
    expect(copyForLeakType('endgame-leak:Q-ending').name).toContain('queen endings')
  })

  it('falls back to a generic label for an unrecognized leak type rather than throwing', () => {
    expect(() => copyForLeakType('something-unknown')).not.toThrow()
    const copy = copyForLeakType('something-unknown')
    expect(copy.name).toBe('something-unknown')
    expect(copy.description.length).toBeGreaterThan(0)
  })
})
