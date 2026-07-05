import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { isPinOrSkewer } from './pinSkewer'

describe('isPinOrSkewer', () => {
  it('is true for a rook pinning a knight to the king on a file', () => {
    const c = new Chess('4k3/8/8/4n3/8/8/8/R6K w - - 0 1')
    c.move('Re1')
    expect(isPinOrSkewer(c, 'w')).toBe(true)
  })

  it('is true for a bishop pinning a knight to the king on a diagonal', () => {
    const c = new Chess('8/8/5B2/8/8/2n5/1k5K/8 w - - 0 1')
    c.move('Bd4')
    expect(isPinOrSkewer(c, 'w')).toBe(true)
  })

  it('is true for a queen pinning a knight to the king on a rank', () => {
    const c = new Chess('8/8/8/8/2n3k1/8/8/Q6K w - - 0 1')
    c.move('Qa4')
    expect(isPinOrSkewer(c, 'w')).toBe(true)
  })

  it('is true for a rook skewering a queen to the king on a rank', () => {
    const c = new Chess('8/8/8/8/2q3k1/8/8/R6K w - - 0 1')
    c.move('Ra4')
    expect(isPinOrSkewer(c, 'w')).toBe(true)
  })

  it('is false when the attacker aligns with only one enemy piece and nothing behind it', () => {
    const c = new Chess('6k1/8/8/8/4n3/8/8/4R2K w - - 0 1')
    c.move('Re2')
    expect(isPinOrSkewer(c, 'w')).toBe(false)
  })

  it('is false when the mover\'s own piece blocks the ray before reaching two enemy pieces', () => {
    const c = new Chess('4k3/8/8/4n3/4P3/8/8/4R2K w - - 0 1')
    c.move('Re2')
    expect(isPinOrSkewer(c, 'w')).toBe(false)
  })

  it('is false when there is no sliding piece of the mover\'s color', () => {
    const c = new Chess('4k3/8/8/8/8/8/8/N3K3 w - - 0 1')
    expect(isPinOrSkewer(c, 'w')).toBe(false)
  })

  it('is false for a pawn-in-front-of-pawn alignment (no tactical value, M1 review B3)', () => {
    const before = new Chess('4k3/8/4p3/8/4p3/8/6K1/7R w - - 0 1')
    before.move('Re1')
    expect(isPinOrSkewer(before, 'w')).toBe(false)
  })

  it('is false when the front piece outvalues the piece behind it (not a genuine skewer)', () => {
    // Rook aligns queen(front) -> knight(behind): capturing/attacking the
    // queen does not threaten to win the lesser knight behind it.
    const c = new Chess('4k3/8/8/8/2q1n3/8/6K1/R7 w - - 0 1')
    c.move('Ra4')
    expect(isPinOrSkewer(c, 'w')).toBe(false)
  })

  it('is false when the alignment already existed before the key move (not created/exploited)', () => {
    const before = new Chess('4k3/8/4n3/8/8/8/6K1/4R3 w - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Kf3')
    // The rook-knight-king pin on the e-file predates this unrelated king
    // move; the mover neither created nor newly exploited it.
    expect(isPinOrSkewer(after, 'w', before, move.to)).toBe(false)
  })

  it('is true when the mover newly creates the alignment with the key move (positive control)', () => {
    const before = new Chess('4k3/8/4n3/8/8/8/6K1/7R w - - 0 1')
    const after = new Chess(before.fen())
    const move = after.move('Re1')
    expect(isPinOrSkewer(after, 'w', before, move.to)).toBe(true)
  })
})
