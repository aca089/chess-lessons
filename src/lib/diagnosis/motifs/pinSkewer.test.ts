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
})
