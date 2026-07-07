import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { lineStepPositions } from './lineStepper'

describe('lineStepPositions', () => {
  it('returns the starting fen plus one fen per applied move', () => {
    const start = '4k3/8/8/8/8/8/8/4K3 w - - 0 1'
    const positions = lineStepPositions(start, ['Kd2', 'Kd7'])
    expect(positions).toHaveLength(3)
    expect(positions[0]).toBe(start)
    const expectedAfterFirst = new Chess(start)
    expectedAfterFirst.move('Kd2')
    expect(positions[1]).toBe(expectedAfterFirst.fen())
  })

  it('returns just the starting fen for an empty line', () => {
    const start = '4k3/8/8/8/8/8/8/4K3 w - - 0 1'
    expect(lineStepPositions(start, [])).toEqual([start])
  })

  it('stops at the first unparseable move without throwing', () => {
    const start = '4k3/8/8/8/8/8/8/4K3 w - - 0 1'
    const positions = lineStepPositions(start, ['Kd2', 'Zz9', 'Kd7'])
    expect(positions).toHaveLength(2)
  })

  it('returns just the fen for a malformed starting fen', () => {
    const positions = lineStepPositions('not-a-fen', ['Kd2'])
    expect(positions).toEqual(['not-a-fen'])
  })
})
