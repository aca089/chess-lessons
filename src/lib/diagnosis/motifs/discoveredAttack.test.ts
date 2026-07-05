import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { isDiscoveredAttack } from './discoveredAttack'

describe('isDiscoveredAttack', () => {
  it('is true when a knight move unveils a rook attack along a file', () => {
    const before = new Chess('q3k3/8/8/8/8/8/N7/R3K3 w - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Nb4')
    expect(isDiscoveredAttack(before, after, 'w', move.to)).toBe(true)
  })

  it('is true when a knight move unveils a queen attack along a diagonal', () => {
    const before = new Chess('7k/8/8/8/8/8/1N6/Q3K3 w - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Nc4+')
    expect(isDiscoveredAttack(before, after, 'w', move.to)).toBe(true)
  })

  it('is true when a knight move unveils a rook attack along a rank', () => {
    const before = new Chess('4k3/8/8/8/8/8/4K3/RN5q w - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Na3')
    expect(isDiscoveredAttack(before, after, 'w', move.to)).toBe(true)
  })

  it('is true for black unveiling a rook attack', () => {
    const before = new Chess('4k2r/8/8/8/7b/8/8/4K2Q b - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Bg5')
    expect(isDiscoveredAttack(before, after, 'b', move.to)).toBe(true)
  })

  it('is false when there is no sliding piece behind the moved piece', () => {
    const before = new Chess('4k3/8/8/8/3N4/8/8/4K3 w - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Nb5')
    expect(isDiscoveredAttack(before, after, 'w', move.to)).toBe(false)
  })

  it('is false when the slider already attacked the same target before the move', () => {
    const before = new Chess('r3k3/8/8/8/8/8/8/R3K1N1 w - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Ne2')
    expect(isDiscoveredAttack(before, after, 'w', move.to)).toBe(false)
  })

  it('excludes the moved piece itself from the slider candidates (no self-discovery)', () => {
    // The bishop's own new attack on a8 after moving must not count as "discovered".
    const before = new Chess('n3k3/8/1P6/1R6/8/8/6B1/4K3 w - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Bh1')
    expect(isDiscoveredAttack(before, after, 'w', move.to)).toBe(false)
  })
})
