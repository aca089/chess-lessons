import { describe, expect, it } from 'vitest'
import type { DrillCard, SrsState } from '../db/types'
import {
  DEFAULT_QUEUE_CAP,
  INITIAL_CLEAN_INTERVAL_DAYS,
  INITIAL_EASE,
  MIN_EASE,
  RETIRE_MIN_INTERVAL_DAYS,
  RETIRE_MIN_REPS,
  getDailyQueue,
  getMixedDailyQueue,
  isRetired,
  recordAttempt,
  updateSrs,
} from './srs'

const DAY_MS = 24 * 60 * 60 * 1000

function freshSrs(overrides: Partial<SrsState> = {}): SrsState {
  return { interval: 0, ease: INITIAL_EASE, dueAt: 0, reps: 0, ...overrides }
}

function makeCard(overrides: Partial<DrillCard> = {}): DrillCard {
  return {
    id: 'g1:10',
    username: 'alice',
    fen: '4k3/8/8/8/8/8/8/R2nK3 w - - 0 1',
    sideToMove: 'w',
    solutionLine: ['Rxd1'],
    userMove: 'Kf1',
    gameId: 'g1',
    playedAt: 1_700_000_000,
    srs: freshSrs(),
    ...overrides,
  }
}

describe('updateSrs', () => {
  it('failed: resets interval to 1 day and drops ease by 0.15', () => {
    const card = makeCard({ srs: freshSrs({ interval: 10, ease: 2.5, reps: 3 }) })
    const now = 1_000_000
    const srs = updateSrs(card, 'failed', now)
    expect(srs.interval).toBe(1)
    expect(srs.ease).toBeCloseTo(2.35)
    expect(srs.dueAt).toBe(now + 1 * DAY_MS)
    expect(srs.reps).toBe(4)
  })

  it('failed: floors ease at 1.3', () => {
    const card = makeCard({ srs: freshSrs({ interval: 10, ease: 1.35, reps: 3 }) })
    const srs = updateSrs(card, 'failed', 0)
    expect(srs.ease).toBe(MIN_EASE)
  })

  it('failed: ease never drops below floor even after repeated fails', () => {
    let card = makeCard({ srs: freshSrs({ interval: 10, ease: 2.5, reps: 0 }) })
    for (let i = 0; i < 20; i++) {
      card = { ...card, srs: updateSrs(card, 'failed', i * DAY_MS) }
    }
    expect(card.srs.ease).toBe(MIN_EASE)
  })

  it('with-hints: multiplies interval by 1.2, leaves ease unchanged', () => {
    const card = makeCard({ srs: freshSrs({ interval: 5, ease: 2.5, reps: 2 }) })
    const now = 500_000
    const srs = updateSrs(card, 'with-hints', now)
    expect(srs.interval).toBeCloseTo(6)
    expect(srs.ease).toBe(2.5)
    expect(srs.dueAt).toBe(now + 6 * DAY_MS)
    expect(srs.reps).toBe(3)
  })

  it('with-hints: uses a 1-day floor as base interval for a never-solved card', () => {
    const card = makeCard({ srs: freshSrs({ interval: 0, ease: 2.5, reps: 0 }) })
    const srs = updateSrs(card, 'with-hints', 0)
    expect(srs.interval).toBeCloseTo(1.2)
  })

  it('clean: first-ever clean solve uses the fixed initial interval of 2 days', () => {
    const card = makeCard({ srs: freshSrs({ interval: 0, ease: 2.5, reps: 0 }) })
    const now = 200_000
    const srs = updateSrs(card, 'clean', now)
    expect(srs.interval).toBe(INITIAL_CLEAN_INTERVAL_DAYS)
    expect(srs.dueAt).toBe(now + INITIAL_CLEAN_INTERVAL_DAYS * DAY_MS)
    expect(srs.reps).toBe(1)
  })

  it('clean: subsequent clean solves multiply interval by ease', () => {
    const card = makeCard({ srs: freshSrs({ interval: 2, ease: 2.5, reps: 1 }) })
    const srs = updateSrs(card, 'clean', 0)
    expect(srs.interval).toBe(5)
    expect(srs.reps).toBe(2)
  })

  it('clean: first solve after a prior failure (reps > 0) still multiplies by ease, not the fixed initial', () => {
    // reps=1 means the card has been attempted once before (a failure), so
    // this is not its "first-ever clean solve" in the reps===0 sense — the
    // existing (possibly small) interval carries forward.
    const card = makeCard({ srs: freshSrs({ interval: 1, ease: 2.35, reps: 1 }) })
    const srs = updateSrs(card, 'clean', 0)
    expect(srs.interval).toBeCloseTo(2.35)
  })
})

describe('isRetired', () => {
  it('is false below the reps threshold', () => {
    expect(isRetired(freshSrs({ reps: 4, interval: 100 }))).toBe(false)
  })

  it('is false below the interval threshold', () => {
    expect(isRetired(freshSrs({ reps: 10, interval: 60 }))).toBe(false)
  })

  it('is true once reps >= 5 and interval > 60', () => {
    expect(isRetired(freshSrs({ reps: RETIRE_MIN_REPS, interval: RETIRE_MIN_INTERVAL_DAYS + 1 }))).toBe(true)
  })

  it('respects an explicit retired flag regardless of reps/interval', () => {
    expect(isRetired(freshSrs({ reps: 0, interval: 0, retired: true }))).toBe(true)
  })
})

describe('recordAttempt', () => {
  it('marks a card retired once it crosses the graduation threshold', () => {
    const card = makeCard({ srs: freshSrs({ interval: 55, ease: 2.5, reps: 4 }) })
    const srs = recordAttempt(card, 'clean', 0)
    expect(srs.reps).toBe(5)
    expect(srs.interval).toBeGreaterThan(RETIRE_MIN_INTERVAL_DAYS)
    expect(srs.retired).toBe(true)
  })

  it('does not retire a card that fails right before it would graduate', () => {
    const card = makeCard({ srs: freshSrs({ interval: 55, ease: 2.5, reps: 4 }) })
    const srs = recordAttempt(card, 'failed', 0)
    expect(srs.retired).toBeUndefined()
  })
})

describe('interval progression over simulated weeks', () => {
  it('a card solved cleanly every review grows past the retirement threshold', () => {
    let card = makeCard({ srs: freshSrs() })
    let now = 0
    const history: number[] = []

    // Simulate reviewing the card each time it comes due, always grading it
    // "clean", for enough cycles to observe graduation.
    for (let i = 0; i < 8; i++) {
      now = card.srs.dueAt
      const srs = recordAttempt(card, 'clean', now)
      history.push(srs.interval)
      card = { ...card, srs }
    }

    // Intervals: 2, 2*2.5=5, 12.5, 31.25, 78.125 (retires here: reps=5, interval>60), ...
    expect(history[0]).toBe(2)
    expect(history[1]).toBe(5)
    expect(history[2]).toBe(12.5)
    expect(history[3]).toBe(31.25)
    expect(history[4]).toBeCloseTo(78.125)
    expect(card.srs.retired).toBe(true)
    // Once retired, further attempts still update srs math but the card
    // should no longer be surfaced by getDailyQueue (checked below).
  })

  it('a struggling card (fails, then hints, then clean) recovers slowly and never retires early', () => {
    let card = makeCard({ srs: freshSrs() })
    let now = 0

    now = card.srs.dueAt
    card = { ...card, srs: recordAttempt(card, 'failed', now) } // interval 1, ease 2.35, reps 1
    expect(card.srs.interval).toBe(1)
    expect(card.srs.ease).toBeCloseTo(2.35)

    now = card.srs.dueAt
    card = { ...card, srs: recordAttempt(card, 'with-hints', now) } // interval 1.2, reps 2
    expect(card.srs.interval).toBeCloseTo(1.2)

    now = card.srs.dueAt
    card = { ...card, srs: recordAttempt(card, 'failed', now) } // interval 1, ease 2.20, reps 3
    expect(card.srs.interval).toBe(1)
    expect(card.srs.ease).toBeCloseTo(2.2)

    now = card.srs.dueAt
    card = { ...card, srs: recordAttempt(card, 'clean', now) } // reps 4, interval carries forward * ease
    expect(card.srs.interval).toBeCloseTo(2.2)
    expect(card.srs.retired).toBeUndefined()

    now = card.srs.dueAt
    card = { ...card, srs: recordAttempt(card, 'clean', now) } // reps 5, interval 2.2*2.2=4.84 — not retired (interval <= 60)
    expect(card.srs.reps).toBe(5)
    expect(card.srs.interval).toBeCloseTo(4.84)
    expect(card.srs.retired).toBeUndefined()
  })
})

describe('getDailyQueue', () => {
  it('returns only cards due at or before now', () => {
    const due = makeCard({ id: 'a', srs: freshSrs({ dueAt: 100 }) })
    const notYetDue = makeCard({ id: 'b', srs: freshSrs({ dueAt: 9999 }) })
    const queue = getDailyQueue([due, notYetDue], 500)
    expect(queue.map((c) => c.id)).toEqual(['a'])
  })

  it('orders newest-mistake-first by playedAt descending', () => {
    const older = makeCard({ id: 'old', playedAt: 100, srs: freshSrs({ dueAt: 0 }) })
    const newer = makeCard({ id: 'new', playedAt: 200, srs: freshSrs({ dueAt: 0 }) })
    const queue = getDailyQueue([older, newer], 1000)
    expect(queue.map((c) => c.id)).toEqual(['new', 'old'])
  })

  it('caps at the given limit, default 6', () => {
    const cards = Array.from({ length: 10 }, (_, i) =>
      makeCard({ id: `c${i}`, playedAt: i, srs: freshSrs({ dueAt: 0 }) }),
    )
    const queue = getDailyQueue(cards, 1000)
    expect(queue).toHaveLength(DEFAULT_QUEUE_CAP)
    const capped = getDailyQueue(cards, 1000, 3)
    expect(capped).toHaveLength(3)
  })

  it('excludes retired cards even if otherwise due', () => {
    const retired = makeCard({ id: 'r', srs: freshSrs({ dueAt: 0, retired: true }) })
    const active = makeCard({ id: 'a', srs: freshSrs({ dueAt: 0 }) })
    const queue = getDailyQueue([retired, active], 1000)
    expect(queue.map((c) => c.id)).toEqual(['a'])
  })

  it('excludes cards that have graduated via reps/interval even without the explicit flag', () => {
    const graduated = makeCard({
      id: 'g',
      srs: freshSrs({ dueAt: 0, reps: RETIRE_MIN_REPS, interval: RETIRE_MIN_INTERVAL_DAYS + 5 }),
    })
    const queue = getDailyQueue([graduated], 1000)
    expect(queue).toHaveLength(0)
  })
})

describe('getMixedDailyQueue', () => {
  it('returns only due game-sourced cards when they already fill the cap, never calling the top-up', () => {
    const cards = Array.from({ length: 3 }, (_, i) => makeCard({ id: `c${i}`, playedAt: i, srs: freshSrs({ dueAt: 0 }) }))
    let topUpCalls = 0
    const queue = getMixedDailyQueue(
      cards,
      (remaining) => {
        topUpCalls++
        return Array.from({ length: remaining }, (_, i) => makeCard({ id: `top-${i}` }))
      },
      1000,
      3,
    )
    expect(queue.map((c) => c.id)).toEqual(['c2', 'c1', 'c0'])
    expect(topUpCalls).toBe(0)
  })

  it('tops up with library cards for the remaining slots when due cards do not fill the cap', () => {
    const cards = [makeCard({ id: 'c0', srs: freshSrs({ dueAt: 0 }) })]
    const queue = getMixedDailyQueue(
      cards,
      (remaining) => Array.from({ length: remaining }, (_, i) => makeCard({ id: `top-${i}` })),
      1000,
      3,
    )
    expect(queue.map((c) => c.id)).toEqual(['c0', 'top-0', 'top-1'])
  })

  it('tops up the full cap when there are no due cards at all', () => {
    const queue = getMixedDailyQueue(
      [],
      (remaining) => Array.from({ length: remaining }, (_, i) => makeCard({ id: `top-${i}` })),
      1000,
      4,
    )
    expect(queue.map((c) => c.id)).toEqual(['top-0', 'top-1', 'top-2', 'top-3'])
  })
})
