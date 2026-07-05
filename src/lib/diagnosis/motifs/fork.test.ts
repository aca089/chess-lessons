import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { isFork } from './fork'

describe('isFork', () => {
  it('is true when a knight attacks a rook and the king simultaneously', () => {
    const c = new Chess('r3k3/8/N7/8/8/8/8/4K3 w - - 0 1')
    c.move('Nc7+')
    expect(isFork(c, 'w')).toBe(true)
  })

  it('is true when a knight attacks two rooks (combined value >= 5)', () => {
    const c = new Chess('4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1')
    c.move('Ne5')
    expect(isFork(c, 'w')).toBe(true)
  })

  it('is false when only one enemy piece is attacked', () => {
    const c = new Chess('4k3/1r6/8/8/2N5/8/8/4K3 w - - 0 1')
    c.move('Na5')
    expect(isFork(c, 'w')).toBe(false)
  })

  it('is false when two pieces are attacked but combined value < 5 and no king', () => {
    const c = new Chess('4k3/8/8/8/2N5/8/1p1p4/6K1 w - - 0 1')
    c.move('Kf2') // waiting move; knight on c4 already attacks both pawns
    expect(isFork(c, 'w')).toBe(false)
  })

  it('counts the king as a fork target regardless of combined value', () => {
    const c = new Chess('r3k3/8/8/8/8/8/8/3QK3 w - - 0 1')
    c.move('Qa4+')
    expect(isFork(c, 'w')).toBe(true)
  })
})
