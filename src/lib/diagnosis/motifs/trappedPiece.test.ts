import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { hasTrappedPiece } from './trappedPiece'

describe('hasTrappedPiece', () => {
  it('is true when a cornered knight has no safe escape square', () => {
    const c = new Chess('n3k3/8/1P6/1R6/8/8/6B1/4K3 w - - 0 1')
    c.move('Bh1')
    expect(hasTrappedPiece(c, 'b')).toBe(true)
  })

  it('is true when a rim bishop has no safe square anywhere along its diagonal', () => {
    const c = new Chess('4k3/7b/8/8/8/8/1R6/Q4KR1 w - - 0 1')
    c.move('Qb1')
    expect(hasTrappedPiece(c, 'b')).toBe(true)
  })

  it('is true for a white knight trapped by black', () => {
    const c = new Chess('4k2r/8/8/8/5q2/6b1/8/3K3N b - - 0 1')
    c.move('Rh5')
    expect(hasTrappedPiece(c, 'w')).toBe(true)
  })

  it('is false when the attacked piece has a free escape square', () => {
    const c = new Chess('4k3/8/8/8/8/2B5/8/n3K3 w - - 0 1')
    c.move('Bb2')
    expect(hasTrappedPiece(c, 'b')).toBe(false)
  })

  it('is false when the victim is undefended but not attacked at all', () => {
    const c = new Chess('4k3/8/8/8/8/8/8/n3K3 w - - 0 1')
    expect(hasTrappedPiece(c, 'b')).toBe(false)
  })

  it('is false when the victim is defended and every attacker is worth more (bad trade)', () => {
    const c = new Chess('4k3/8/8/3Q4/8/1r6/2n5/n5K1 w - - 0 1')
    c.move('Qd4')
    expect(hasTrappedPiece(c, 'w')).toBe(false) // no white victims
    expect(hasTrappedPiece(c, 'b')).toBe(false) // knight a1 defended, queen is a bad trade
  })

  it('treats an undefended victim as a genuine threat regardless of attacker value', () => {
    // The rim-bishop fixture: queen (9) attacks bishop (3), bishop is undefended —
    // still a real threat even though the checker does not compare piece values here.
    const c = new Chess('4k3/7b/8/8/8/8/1R6/Q4KR1 w - - 0 1')
    c.move('Qb1')
    expect(hasTrappedPiece(c, 'b')).toBe(true)
  })
})
