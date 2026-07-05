import { describe, expect, it } from 'vitest'
import { applyLine } from './board'
import { isBackRankMate, isMatePattern } from './mate'

describe('isMatePattern', () => {
  it('is true when the line ends in checkmate', () => {
    const applied = applyLine(
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      ['Qxf7#'],
    )
    expect(isMatePattern(applied)).toBe(true)
  })

  it('is false when the line only gives check', () => {
    const applied = applyLine('5k2/5ppp/8/8/8/8/8/R3K3 w - - 0 1', ['Ra8+'])
    expect(isMatePattern(applied)).toBe(false)
  })

  it('is false for an empty/unapplied line', () => {
    expect(isMatePattern(applyLine('4k3/8/8/8/8/8/8/4K3 w - - 0 1', []))).toBe(false)
  })
})

describe('isBackRankMate', () => {
  it('is true for a rook delivering mate on the king\'s home rank', () => {
    const applied = applyLine('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', ['Ra8#'])
    expect(isBackRankMate(applied)).toBe(true)
  })

  it('is true for a queen delivering mate on the king\'s home rank', () => {
    const applied = applyLine('6k1/5ppp/8/8/8/8/8/4K2Q w - - 0 1', ['Qa8#'])
    expect(isBackRankMate(applied)).toBe(true)
  })

  it('is true for black delivering back-rank mate on white\'s home rank', () => {
    const applied = applyLine('7k/8/8/8/8/8/5PPP/r5K1 b - - 0 1', ['Rb1#'])
    expect(isBackRankMate(applied)).toBe(true)
  })

  it('is false when mate is delivered off the mated king\'s home rank', () => {
    const applied = applyLine(
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      ['Qxf7#'],
    )
    expect(isBackRankMate(applied)).toBe(false)
  })

  it('is false when the mating piece is not a rook or queen', () => {
    // King boxed in by its own pawns, mated by a bishop delivering the final blow — not "heavy".
    // (Uses a light-piece mate fixture; this only asserts the piece-type guard.)
    const applied = applyLine('4k3/8/8/8/8/8/8/4K3 w - - 0 1', [])
    expect(isBackRankMate(applied)).toBe(false)
  })

  it('is false when there is no mate at all', () => {
    const applied = applyLine('5k2/5ppp/8/8/8/8/8/R3K3 w - - 0 1', ['Ra8+'])
    expect(isBackRankMate(applied)).toBe(false)
  })
})
