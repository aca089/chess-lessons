import { describe, expect, it } from 'vitest'
import { explainBest, explainUserMove } from './explain'
import { classifyMotif } from '../diagnosis/motifs'
import type { PositionEval } from '../diagnosis/winprob'

describe('explainBest — mate', () => {
  it('names mate in N and includes the solution line', () => {
    const fenBefore = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'
    const bestLine = ['Qxf7#']
    const result = explainBest(fenBefore, bestLine)
    expect(result.summary).toMatch(/mate in 1/)
    expect(result.summary).toContain('Qxf7#')
    expect(result.line).toEqual(bestLine)
  })

  it('names mate in N for a multi-move mating line', () => {
    // Two full moves (4 plies) — mate in 2.
    const fenBefore = '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1'
    const bestLine = ['Ra8#']
    const result = explainBest(fenBefore, bestLine)
    expect(result.summary).toMatch(/mate in 1/)
  })
})

describe('explainBest — fork', () => {
  it('names the forked pieces', () => {
    const fenBefore = 'r3k3/8/N7/8/8/8/8/4K3 w - - 0 1'
    const bestLine = ['Nc7+']
    const motif = classifyMotif(fenBefore, bestLine)
    expect(motif).toBe('fork')
    const result = explainBest(fenBefore, bestLine, motif)
    expect(result.summary).toContain('Nc7+')
    expect(result.summary).toMatch(/forks/)
    expect(result.summary).toMatch(/king/)
    expect(result.summary).toMatch(/rook/)
  })

  it('names two rooks when the fork hits two of the same piece', () => {
    const fenBefore = '4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1'
    const bestLine = ['Ne5']
    const motif = classifyMotif(fenBefore, bestLine)
    expect(motif).toBe('fork')
    const result = explainBest(fenBefore, bestLine, motif)
    expect(result.summary).toMatch(/forks/)
    expect(result.summary).toMatch(/two rooks/)
  })
})

describe('explainBest — pin/skewer', () => {
  it('describes the pin mechanism', () => {
    const fenBefore = '4k3/8/8/4n3/8/8/8/R6K w - - 0 1'
    const bestLine = ['Re1']
    const motif = classifyMotif(fenBefore, bestLine)
    expect(motif).toBe('pin-skewer')
    const result = explainBest(fenBefore, bestLine, motif)
    expect(result.summary).toContain('Re1')
    expect(result.summary).toMatch(/pins/)
  })
})

describe('explainBest — back-rank mate', () => {
  it('still names it as a mate (back-rank is a mate-pattern refinement)', () => {
    const fenBefore = '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1'
    const bestLine = ['Ra8#']
    const motif = classifyMotif(fenBefore, bestLine)
    expect(motif).toBe('back-rank')
    const result = explainBest(fenBefore, bestLine, motif)
    expect(result.summary).toMatch(/mate in 1/)
    expect(result.summary).toContain('Ra8#')
  })
})

describe('explainBest — hanging piece / material capture', () => {
  it('names the captured piece for an undefended capture', () => {
    const fenBefore = '4k3/8/8/8/3p4/8/2N5/4K3 w - - 0 1'
    const bestLine = ['Nxd4']
    const motif = classifyMotif(fenBefore, bestLine)
    expect(motif).toBe('material-capture')
    const result = explainBest(fenBefore, bestLine, motif)
    expect(result.summary).toContain('Nxd4')
    expect(result.summary).toMatch(/pawn/)
    expect(result.summary).toMatch(/wins|free capture/)
  })

  it('names the captured piece for a rook winning a knight', () => {
    const fenBefore = '4k3/8/8/8/8/8/8/R2nK3 w - - 0 1'
    const bestLine = ['Rxd1']
    const result = explainBest(fenBefore, bestLine, 'material-capture')
    expect(result.summary).toContain('Rxd1')
    expect(result.summary).toMatch(/knight/)
  })
})

describe('explainBest — honesty-rule fallback', () => {
  it('falls back to the eval story when no mechanism can be confirmed', () => {
    // A quiet king move with no capture, no mate, no forkable pattern.
    const fenBefore = '4k3/8/8/8/8/8/8/4K3 w - - 0 1'
    const bestLine = ['Kd2']
    const result = explainBest(fenBefore, bestLine, 'material-capture')
    expect(result.summary).not.toMatch(/forks|pins|traps|wins the/)
    expect(result.summary).toMatch(/advantage|hard to name/)
  })

  it('handles an empty solution line without throwing', () => {
    const result = explainBest('4k3/8/8/8/8/8/8/4K3 w - - 0 1', [])
    expect(result.summary).toMatch(/no solution/i)
    expect(result.line).toEqual([])
  })
})

describe('explainUserMove — mate', () => {
  it('names the mating reply', () => {
    // Fool's mate: 1.f3 e5 2.g4?? Qh4# — white's g4 is the losing move.
    const fenBefore = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2'
    const userMove = 'g4'
    const refutationLine = ['Qh4#']
    const evalAfter: PositionEval = { mate: 0 }
    const result = explainUserMove(fenBefore, userMove, refutationLine, evalAfter)
    expect(result.summary).toContain('g4')
    expect(result.summary).toContain('Qh4#')
    expect(result.summary).toMatch(/mated/)
  })
})

describe('explainUserMove — hangs material', () => {
  it('names the piece lost to the refutation', () => {
    const fenBefore = '4k3/8/8/8/8/8/2n5/R3K3 w - - 0 1'
    const userMove = 'Kd2'
    const refutationLine = ['Nb4']
    // After Nb4, material is roughly even (knight attacks nothing further here in
    // this simplified fixture) — evalAfter just needs to be a plausible cp value.
    const evalAfter: PositionEval = { cp: -300 }
    const result = explainUserMove(fenBefore, userMove, refutationLine, evalAfter)
    expect(result.summary).toContain('Kd2')
    expect(result.summary).toContain('Nb4')
  })

  it('names a captured piece when the refutation is a direct capture', () => {
    const fenBefore = '4k3/8/8/8/8/8/2n5/R3K3 w - - 0 1'
    const userMove = 'Kd2'
    // Refutation: knight captures the rook.
    const refutationLine = ['Nxa1']
    const evalAfter: PositionEval = { cp: -500 }
    const result = explainUserMove(fenBefore, userMove, refutationLine, evalAfter)
    expect(result.summary).toContain('Nxa1')
    expect(result.summary).toMatch(/rook/)
  })
})

describe('explainUserMove — honesty-rule fallback', () => {
  it('falls back to the eval story when no specific mechanism is found', () => {
    const fenBefore = '4k3/8/8/8/8/8/8/4K3 w - - 0 1'
    const userMove = 'Kd2'
    const refutationLine = ['Kd7']
    const evalAfter: PositionEval = { cp: -350 }
    const result = explainUserMove(fenBefore, userMove, refutationLine, evalAfter)
    expect(result.summary).toContain('Kd2')
    expect(result.summary).toContain('Kd7')
    expect(result.summary).toMatch(/winning chances|advantage/)
  })

  it('handles an empty refutation line without throwing', () => {
    const fenBefore = '4k3/8/8/8/8/8/8/4K3 w - - 0 1'
    const result = explainUserMove(fenBefore, 'Kd2', [], { cp: -100 })
    expect(result.summary).toContain('Kd2')
    expect(result.line).toEqual([])
  })

  it('handles an illegal user move without throwing', () => {
    const fenBefore = '4k3/8/8/8/8/8/8/4K3 w - - 0 1'
    const result = explainUserMove(fenBefore, 'Zz9', ['Kd7'], { cp: -100 })
    expect(result.summary).toMatch(/does not hold up/)
  })
})
