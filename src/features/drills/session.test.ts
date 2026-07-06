import { describe, expect, it } from 'vitest'
import type { DrillCard } from '../../lib/db/types'
import {
  attemptMove,
  gradeSession,
  getDailyQueue,
  hintSquare,
  isOriginalMistake,
  markHintUsed,
  showSolution,
  startCardSession,
} from './session'

const MATE_IN_1_FEN = '6k1/5ppp/8/8/8/8/8/R6K w - - 0 1'
const TWO_PLY_FEN = 'r3k3/8/8/8/8/8/8/4K3 w - - 0 1'

function mv(from: string, to: string) {
  return { from, to }
}

function makeCard(overrides: Partial<DrillCard> = {}): DrillCard {
  return {
    id: 'g1:5',
    username: 'alice',
    fen: MATE_IN_1_FEN,
    sideToMove: 'w',
    solutionLine: ['Ra8'],
    userMove: 'Kh2',
    gameId: 'g1',
    playedAt: 1_700_000_000,
    srs: { interval: 0, ease: 2.5, dueAt: 1_700_000_000, reps: 0 },
    ...overrides,
  }
}

describe('startCardSession', () => {
  it('starts at the card fen with cursor 0', () => {
    const state = startCardSession(makeCard())
    expect(state.fen).toBe(MATE_IN_1_FEN)
    expect(state.cursor).toBe(0)
    expect(state.complete).toBe(false)
    expect(state.usedHelp).toBe(false)
  })

  it('is immediately complete for an empty solution line', () => {
    const state = startCardSession(makeCard({ solutionLine: [] }))
    expect(state.complete).toBe(true)
  })
})

describe('attemptMove', () => {
  it('completes a one-move solution and marks done with no reply', () => {
    const state = startCardSession(makeCard())
    const { state: next, outcome } = attemptMove(state, mv('a1', 'a8'))
    expect(outcome.kind).toBe('correct')
    if (outcome.kind === 'correct') {
      expect(outcome.done).toBe(true)
      expect(outcome.replySan).toBeUndefined()
    }
    expect(next.complete).toBe(true)
  })

  it('advances the cursor and auto-plays the opponent reply for a multi-ply line', () => {
    const card = makeCard({ fen: TWO_PLY_FEN, solutionLine: ['Kd2', 'Kd8'], userMove: 'Kf1' })
    const state = startCardSession(card)
    const { state: next, outcome } = attemptMove(state, mv('e1', 'd2'))
    expect(outcome.kind).toBe('correct')
    if (outcome.kind === 'correct') {
      expect(outcome.done).toBe(true)
      expect(outcome.replySan).toBe('Kd8')
    }
    expect(next.cursor).toBe(2)
    expect(next.complete).toBe(true)
  })

  it('rejects a wrong move and reports the attempted fen without advancing the card fen', () => {
    const state = startCardSession(makeCard())
    const { state: next, outcome } = attemptMove(state, mv('h1', 'h2'))
    expect(outcome.kind).toBe('wrong-move')
    expect(next.fen).toBe(MATE_IN_1_FEN) // unchanged — caller snaps back
    expect(next.cursor).toBe(0)
  })

  it('reports illegal for a move that cannot be played at all', () => {
    const state = startCardSession(makeCard())
    const { outcome } = attemptMove(state, mv('a1', 'a1')) // no-op "move", chess.js rejects it outright
    expect(outcome.kind).toBe('illegal')
  })

  it('reports illegal once the card is already complete', () => {
    const state = { ...startCardSession(makeCard()), cursor: 1, complete: true }
    const { outcome } = attemptMove(state, mv('a1', 'a8'))
    expect(outcome.kind).toBe('illegal')
  })
})

describe('isOriginalMistake', () => {
  it('detects the user replaying their own losing move at the start of the line', () => {
    const state = startCardSession(makeCard({ userMove: 'Kh2' }))
    expect(isOriginalMistake(state, mv('h1', 'h2'))).toBe(true)
  })

  it('is false for a different move', () => {
    const state = startCardSession(makeCard({ userMove: 'Kh2' }))
    expect(isOriginalMistake(state, mv('a1', 'a8'))).toBe(false)
  })

  it('is false once past the first move', () => {
    const card = makeCard({ fen: TWO_PLY_FEN, solutionLine: ['Kd2', 'Kd8'], userMove: 'Kf1' })
    const state = { ...startCardSession(card), cursor: 1 }
    expect(isOriginalMistake(state, mv('e1', 'f1'))).toBe(false)
  })
})

describe('hintSquare', () => {
  it('returns the from-square of the next expected move', () => {
    const state = startCardSession(makeCard())
    expect(hintSquare(state)).toBe('a1')
  })

  it('is undefined once the line is exhausted', () => {
    const state = { ...startCardSession(makeCard()), cursor: 1 }
    expect(hintSquare(state)).toBeUndefined()
  })
})

describe('markHintUsed / showSolution / gradeSession', () => {
  it('grades a clean solve with no help as clean', () => {
    const state = startCardSession(makeCard())
    expect(gradeSession(state)).toBe('clean')
  })

  it('grades a hinted solve as with-hints', () => {
    const state = markHintUsed(startCardSession(makeCard()))
    expect(gradeSession(state)).toBe('with-hints')
  })

  it('grades a shown solution as failed and completes the card', () => {
    const state = showSolution(startCardSession(makeCard()))
    expect(state.complete).toBe(true)
    expect(gradeSession(state)).toBe('failed')
  })

  it('show solution replays the remainder of a multi-ply line', () => {
    const card = makeCard({ fen: TWO_PLY_FEN, solutionLine: ['Kd2', 'Kd8'], userMove: 'Kf1' })
    const state = showSolution(startCardSession(card))
    expect(state.cursor).toBe(2)
    expect(state.complete).toBe(true)
  })
})

describe('getDailyQueue', () => {
  function dueCard(id: string, dueAt: number, playedAt: number): DrillCard {
    return makeCard({ id, playedAt, srs: { interval: 0, ease: 2.5, dueAt, reps: 0 } })
  }

  it('filters out cards not yet due', () => {
    const now = 1_000_000
    const cards = [dueCard('a', now - 1, 1), dueCard('b', now + 1, 2)]
    expect(getDailyQueue(cards, now).map((c) => c.id)).toEqual(['a'])
  })

  it('orders newest-mistake-first', () => {
    const now = 1_000_000
    const cards = [dueCard('old', now, 100), dueCard('new', now, 500)]
    expect(getDailyQueue(cards, now).map((c) => c.id)).toEqual(['new', 'old'])
  })

  it('caps the queue at the given size', () => {
    const now = 1_000_000
    const cards = Array.from({ length: 10 }, (_, i) => dueCard(`c${i}`, now, i))
    expect(getDailyQueue(cards, now, { cap: 3 })).toHaveLength(3)
  })

  it('defaults to a cap of 6', () => {
    const now = 1_000_000
    const cards = Array.from({ length: 10 }, (_, i) => dueCard(`c${i}`, now, i))
    expect(getDailyQueue(cards, now)).toHaveLength(6)
  })
})
