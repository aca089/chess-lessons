import { describe, expect, it } from 'vitest'
import type { LeakType } from '../../diagnosis'
import { libraryCategoriesForLeak } from './match'

describe('libraryCategoriesForLeak', () => {
  it('maps hanging-pieces to hanging-piece', () => {
    expect(libraryCategoriesForLeak('hanging-pieces')).toEqual(['hanging-piece'])
  })

  it('maps conversion-failure to conversion-technique', () => {
    expect(libraryCategoriesForLeak('conversion-failure')).toEqual(['conversion-technique'])
  })

  it('maps any endgame-leak signature to endgame-technique', () => {
    expect(libraryCategoriesForLeak('endgame-leak:R-ending' as LeakType)).toEqual(['endgame-technique'])
    expect(libraryCategoriesForLeak('endgame-leak:pawn-ending' as LeakType)).toEqual(['endgame-technique'])
  })

  it('maps each missed-tactics motif to its matching library category', () => {
    expect(libraryCategoriesForLeak('missed-tactics:fork')).toEqual(['fork'])
    expect(libraryCategoriesForLeak('missed-tactics:pin-skewer')).toEqual(['pin-skewer'])
    expect(libraryCategoriesForLeak('missed-tactics:back-rank')).toEqual(['back-rank'])
    expect(libraryCategoriesForLeak('missed-tactics:discovered-attack')).toEqual(['discovered-attack'])
    expect(libraryCategoriesForLeak('missed-tactics:trapped-piece')).toEqual(['trapped-piece'])
  })

  it('falls back mate-pattern to back-rank and material-capture to hanging-piece', () => {
    expect(libraryCategoriesForLeak('missed-tactics:mate-pattern')).toEqual(['back-rank'])
    expect(libraryCategoriesForLeak('missed-tactics:material-capture')).toEqual(['hanging-piece'])
  })

  it('returns no categories for leaks with no library analogue', () => {
    expect(libraryCategoriesForLeak('fast-move-blunders')).toEqual([])
    expect(libraryCategoriesForLeak('time-pressure-errors')).toEqual([])
    expect(libraryCategoriesForLeak('opening-leak:B00' as LeakType)).toEqual([])
    expect(libraryCategoriesForLeak('tilt')).toEqual([])
  })
})
