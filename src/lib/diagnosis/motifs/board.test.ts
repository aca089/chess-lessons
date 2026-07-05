import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import {
  allPieces,
  applyLine,
  fileOf,
  homeRank,
  opponent,
  pseudoDestinations,
  rankOf,
  squareOf,
} from './board'

describe('allPieces', () => {
  it('lists every piece on the board with square/type/color', () => {
    const chess = new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
    const pieces = allPieces(chess)
    expect(pieces).toHaveLength(2)
    expect(pieces).toEqual(
      expect.arrayContaining([
        { square: 'e8', type: 'k', color: 'b' },
        { square: 'e1', type: 'k', color: 'w' },
      ]),
    )
  })
})

describe('applyLine', () => {
  it('applies a sequence of SAN moves and reports checkmate', () => {
    const result = applyLine(
      'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      ['Qxf7#'],
    )
    expect(result.fullyApplied).toBe(true)
    expect(result.endsInMate).toBe(true)
    expect(result.positions).toHaveLength(1)
    expect(result.lastMove).toEqual({ piece: 'q', to: 'f7' })
  })

  it('stops and reports fullyApplied=false on an unparseable move', () => {
    const result = applyLine('4k3/8/8/8/8/8/8/4K3 w - - 0 1', ['Zz9'])
    expect(result.fullyApplied).toBe(false)
    expect(result.positions).toHaveLength(0)
  })

  it('returns an empty, unapplied result for a malformed FEN', () => {
    const result = applyLine('not-a-fen', ['e4'])
    expect(result.fullyApplied).toBe(false)
    expect(result.positions).toHaveLength(0)
    expect(result.endsInMate).toBe(false)
  })

  it('applies multiple moves, snapshotting the position after each', () => {
    const result = applyLine('4k3/8/8/8/8/8/8/4K3 w - - 0 1', ['Kd1', 'Kd8'])
    expect(result.fullyApplied).toBe(true)
    expect(result.positions).toHaveLength(2)
    expect(result.positions[0]?.fen()).toContain('3K4')
  })
})

describe('opponent', () => {
  it('flips white to black and back', () => {
    expect(opponent('w')).toBe('b')
    expect(opponent('b')).toBe('w')
  })
})

describe('fileOf / rankOf / squareOf', () => {
  it('computes 0-based file and rank from a square', () => {
    expect(fileOf('a1')).toBe(0)
    expect(rankOf('a1')).toBe(0)
    expect(fileOf('h8')).toBe(7)
    expect(rankOf('h8')).toBe(7)
  })

  it('round-trips squareOf with fileOf/rankOf', () => {
    expect(squareOf(0, 0)).toBe('a1')
    expect(squareOf(7, 7)).toBe('h8')
    expect(squareOf(4, 3)).toBe('e4')
  })

  it('returns undefined for out-of-board coordinates', () => {
    expect(squareOf(-1, 0)).toBeUndefined()
    expect(squareOf(8, 0)).toBeUndefined()
    expect(squareOf(0, -1)).toBeUndefined()
    expect(squareOf(0, 8)).toBeUndefined()
  })
})

describe('homeRank', () => {
  it('is rank 0 for white and rank 7 for black', () => {
    expect(homeRank('w')).toBe(0)
    expect(homeRank('b')).toBe(7)
  })
})

describe('pseudoDestinations', () => {
  it('returns empty for an empty square', () => {
    const chess = new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
    expect(pseudoDestinations(chess, 'a1')).toEqual([])
  })

  it('computes knight destinations, excluding own-piece squares', () => {
    const chess = new Chess('4k3/8/8/8/8/8/1P6/N3K3 w - - 0 1')
    const destinations = pseudoDestinations(chess, 'a1')
    // Knight on a1 reaches b3 and c2 only; b2 is occupied by its own pawn and excluded structurally.
    expect(destinations.sort()).toEqual(['b3', 'c2'])
  })

  it('includes enemy-occupied squares as capturable destinations', () => {
    const chess = new Chess('4k3/8/8/8/8/1p6/8/N3K3 w - - 0 1')
    const destinations = pseudoDestinations(chess, 'a1')
    expect(destinations).toContain('b3')
  })

  it('stops a sliding ray at the first blocker but includes an enemy blocker square', () => {
    const chess = new Chess('4k3/8/8/8/4p3/8/8/4R2K w - - 0 1')
    const destinations = pseudoDestinations(chess, 'e1')
    expect(destinations).toContain('e4') // captures the blocking pawn
    expect(destinations).not.toContain('e5') // but the ray stops there
  })
})
