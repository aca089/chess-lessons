import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from '../db/schema'
import { getLeaks } from '../db/leaks'
import type { ErrorEvent, GameErrorRecord } from './events'
import type { GameLeakInput, LeakCandidate } from './leaks'
import {
  bandWeight,
  computeLeaks,
  computeLeaksAndPersist,
  confidence,
  confidenceTier,
  eloCost,
} from './rank'

function makeCandidate(overrides: Partial<LeakCandidate> = {}): LeakCandidate {
  return {
    leakType: 'hanging-pieces',
    events: [{ gameId: 'g1', ply: 10 }],
    gamesAffected: 1,
    pointsLost: 100,
    totalGames: 10,
    minSample: 5,
    sampleSize: 5,
    earliestEndTime: 1000,
    latestEndTime: 2000,
    ...overrides,
  }
}

function makeEvent(overrides: Partial<ErrorEvent> = {}): ErrorEvent {
  return {
    gameId: 'g1',
    ply: 10,
    fenBefore: '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
    userMove: 'Kd1',
    bestLine: [],
    drop: 35,
    grade: 'blunder',
    phase: 'middlegame',
    clockBefore: 300,
    timeSpent: 5,
    ...overrides,
  }
}

function makeErrors(overrides: Partial<GameErrorRecord> = {}): GameErrorRecord {
  return {
    gameId: 'g1',
    events: [],
    acplEquivalent: 5,
    reachedWinning: false,
    result: 'win',
    startedWithinMinutesOfPreviousLoss: false,
    ...overrides,
  }
}

function makeGame(overrides: Partial<GameLeakInput> = {}): GameLeakInput {
  return {
    gameId: 'g1',
    endTime: 1_000_000,
    baseSecs: 600,
    lostOnTime: false,
    errors: makeErrors(),
    ...overrides,
  }
}

describe('eloCost', () => {
  it('is zero for a candidate with no points lost', () => {
    expect(eloCost(makeCandidate({ pointsLost: 0 }))).toBe(-0)
  })

  it('increases as points lost increases, holding games fixed', () => {
    const small = eloCost(makeCandidate({ pointsLost: 50 }))
    const large = eloCost(makeCandidate({ pointsLost: 400 }))
    expect(large).toBeGreaterThan(small)
  })

  it('is 0 for a candidate with no games (guards the log domain, does not throw)', () => {
    expect(eloCost(makeCandidate({ totalGames: 0 }))).toBe(0)
  })

  it('matches the taxonomy formula for a hand-computed case', () => {
    // pointsLostPerGame = 300/100/10 = 0.3; eloCost = -400*log10(1/(0.8)-1)
    const expected = -400 * Math.log10(1 / (0.5 + 0.3) - 1)
    expect(eloCost(makeCandidate({ pointsLost: 300, totalGames: 10 }))).toBeCloseTo(expected, 6)
  })
})

describe('bandWeight', () => {
  it('applies under-1000 weights (leaks 1,3 x1.5, leaks 6,7 x0.5)', () => {
    expect(bandWeight('fast-move-blunders', 800)).toBe(1.5)
    expect(bandWeight('hanging-pieces', 800)).toBe(1.5)
    expect(bandWeight('opening-leak:C50', 800)).toBe(0.5)
    expect(bandWeight('endgame-leak:R-ending', 800)).toBe(0.5)
    expect(bandWeight('tilt', 800)).toBe(1.0)
  })

  it('applies 1000-1400 weights (leaks 3,4,1 x1.2)', () => {
    expect(bandWeight('hanging-pieces', 1200)).toBe(1.2)
    expect(bandWeight('missed-tactics:fork', 1200)).toBe(1.2)
    expect(bandWeight('fast-move-blunders', 1200)).toBe(1.2)
    expect(bandWeight('tilt', 1200)).toBe(1.0)
  })

  it('applies 1400-1800: all x1.0', () => {
    expect(bandWeight('hanging-pieces', 1600)).toBe(1.0)
    expect(bandWeight('opening-leak:C50', 1600)).toBe(1.0)
  })

  it('applies over-1800 weights (leaks 6,7,5 x1.2)', () => {
    expect(bandWeight('opening-leak:C50', 2000)).toBe(1.2)
    expect(bandWeight('endgame-leak:R-ending', 2000)).toBe(1.2)
    expect(bandWeight('conversion-failure', 2000)).toBe(1.2)
    expect(bandWeight('hanging-pieces', 2000)).toBe(1.0)
  })

  it('treats band boundaries as documented (999 vs 1000, 1399 vs 1400, 1799 vs 1800)', () => {
    expect(bandWeight('fast-move-blunders', 999)).toBe(1.5)
    expect(bandWeight('fast-move-blunders', 1000)).toBe(1.2)
    expect(bandWeight('missed-tactics:fork', 1399)).toBe(1.2)
    expect(bandWeight('missed-tactics:fork', 1400)).toBe(1.0)
    expect(bandWeight('opening-leak:C50', 1799)).toBe(1.0)
    expect(bandWeight('opening-leak:C50', 1800)).toBe(1.2)
  })
})

describe('confidence', () => {
  it('is min(1, sampleSize / (2*minSample))', () => {
    expect(confidence(makeCandidate({ sampleSize: 5, minSample: 5 }))).toBeCloseTo(0.5, 6)
    expect(confidence(makeCandidate({ sampleSize: 10, minSample: 5 }))).toBe(1)
    expect(confidence(makeCandidate({ sampleSize: 20, minSample: 5 }))).toBe(1)
  })
})

describe('confidenceTier', () => {
  it('tiers low/medium/high at the documented boundaries', () => {
    expect(confidenceTier(0)).toBe('low')
    expect(confidenceTier(0.49)).toBe('low')
    expect(confidenceTier(0.5)).toBe('medium')
    expect(confidenceTier(0.79)).toBe('medium')
    expect(confidenceTier(0.8)).toBe('high')
    expect(confidenceTier(1)).toBe('high')
  })
})

describe('computeLeaks', () => {
  it('sorts ranked leaks by weighted Elo cost descending', () => {
    const games: GameLeakInput[] = [
      makeGame({
        gameId: 'g1',
        errors: makeErrors({
          gameId: 'g1',
          events: Array.from({ length: 6 }, (_, i) =>
            makeEvent({ gameId: 'g1', ply: i, grade: 'blunder', timeSpent: 2, clockBefore: 400, drop: 90 }),
          ),
        }),
      }),
      makeGame({
        gameId: 'g2',
        errors: makeErrors({
          gameId: 'g2',
          events: Array.from({ length: 6 }, (_, i) =>
            makeEvent({ gameId: 'g2', ply: i, clockBefore: 30, drop: 20 }),
          ),
        }),
      }),
    ]
    const { ranked } = computeLeaks(games, 1500)
    expect(ranked.length).toBeGreaterThan(0)
    for (let i = 1; i < ranked.length; i++) {
      const prev = ranked[i - 1]
      const curr = ranked[i]
      if (prev && curr) {
        expect(prev.weightedEloCost).toBeGreaterThanOrEqual(curr.weightedEloCost)
      }
    }
  })

  it('keeps below-min-sample leaks out of ranked and puts them in collecting', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [makeEvent({ grade: 'blunder', timeSpent: 2, clockBefore: 400 })],
      }),
    })
    const { ranked, collecting } = computeLeaks([game], 1500)
    const rankedFastMove = ranked.find((l) => l.leakType === 'fast-move-blunders')
    const collectingFastMove = collecting.find((l) => l.leakType === 'fast-move-blunders')
    expect(rankedFastMove).toBeUndefined()
    expect(collectingFastMove).toBeDefined()
    expect(collectingFastMove?.meetsMinSample).toBe(false)
  })

  it('promotes a leak to ranked once it meets its min sample', () => {
    const games = Array.from({ length: 5 }, (_, i) =>
      makeGame({
        gameId: `g${i}`,
        errors: makeErrors({
          gameId: `g${i}`,
          events: [makeEvent({ gameId: `g${i}`, grade: 'blunder', timeSpent: 2, clockBefore: 400 })],
        }),
      }),
    )
    const { ranked } = computeLeaks(games, 1500)
    const fastMove = ranked.find((l) => l.leakType === 'fast-move-blunders')
    expect(fastMove).toBeDefined()
    expect(fastMove?.meetsMinSample).toBe(true)
  })

  it('reports a leak at exactly the 2-sample reporting floor, flagged as an early signal', () => {
    const games = Array.from({ length: 2 }, (_, i) =>
      makeGame({
        gameId: `g${i}`,
        errors: makeErrors({
          gameId: `g${i}`,
          events: [makeEvent({ gameId: `g${i}`, grade: 'blunder', timeSpent: 2, clockBefore: 400 })],
        }),
      }),
    )
    const { ranked, collecting } = computeLeaks(games, 1500)
    const fastMove = ranked.find((l) => l.leakType === 'fast-move-blunders')
    expect(fastMove).toBeDefined()
    expect(collecting.find((l) => l.leakType === 'fast-move-blunders')).toBeUndefined()
    expect(fastMove?.meetsReportingFloor).toBe(true)
    expect(fastMove?.meetsMinSample).toBe(false) // MIN_SAMPLE for leak #1 is 5, so still below full confidence
    expect(fastMove?.earlySignal).toBe(true)
    expect(fastMove?.sampleUnit).toBe('events')
  })

  it('puts a single-sample (below-floor) detection only in collecting, not ranked', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [makeEvent({ grade: 'blunder', timeSpent: 2, clockBefore: 400 })],
      }),
    })
    const { ranked, collecting } = computeLeaks([game], 1500)
    const rankedFastMove = ranked.find((l) => l.leakType === 'fast-move-blunders')
    const collectingFastMove = collecting.find((l) => l.leakType === 'fast-move-blunders')
    expect(rankedFastMove).toBeUndefined()
    expect(collectingFastMove).toBeDefined()
    expect(collectingFastMove?.meetsReportingFloor).toBe(false)
    expect(collectingFastMove?.earlySignal).toBe(false)
  })

  it('is deterministic: same input produces the same ranked/collecting output', () => {
    const games = Array.from({ length: 5 }, (_, i) =>
      makeGame({
        gameId: `g${i}`,
        errors: makeErrors({
          gameId: `g${i}`,
          events: [makeEvent({ gameId: `g${i}`, grade: 'blunder', timeSpent: 2, clockBefore: 400 })],
        }),
      }),
    )
    const first = computeLeaks(games, 1500)
    const second = computeLeaks(games, 1500)
    expect(first).toEqual(second)
  })
})

describe('computeLeaksAndPersist', () => {
  let db: ChessLeakDatabase

  beforeEach(async () => {
    db = createDatabase(`test-db-${Math.random()}`)
    await db.open()
  })

  it('persists both ranked and collecting leaks scoped to the username', async () => {
    const game = makeGame({
      errors: makeErrors({
        events: [makeEvent({ grade: 'blunder', timeSpent: 2, clockBefore: 400 })],
      }),
    })
    await computeLeaksAndPersist(db, 'alice', [game], 1500, 5000)
    const stored = await getLeaks(db, 'alice')
    expect(stored.length).toBeGreaterThan(0)
    expect(stored.every((l) => l.username === 'alice')).toBe(true)
    expect(stored.every((l) => l.computedAt === 5000)).toBe(true)
  })

  it('always fully recomputes: a second run with fewer leaks reflects the new, smaller event set', async () => {
    const gameWithBlunder = makeGame({
      errors: makeErrors({
        events: [makeEvent({ grade: 'blunder', timeSpent: 2, clockBefore: 400 })],
      }),
    })
    await computeLeaksAndPersist(db, 'alice', [gameWithBlunder], 1500, 1000)
    const afterFirst = await getLeaks(db, 'alice')
    const fastMoveFirst = afterFirst.find((l) => l.leakType === 'fast-move-blunders')
    expect(fastMoveFirst?.events).toHaveLength(1)
    expect(fastMoveFirst?.computedAt).toBe(1000)

    const cleanGame = makeGame({ errors: makeErrors({ events: [] }) })
    await computeLeaksAndPersist(db, 'alice', [cleanGame], 1500, 2000)
    const afterSecond = await getLeaks(db, 'alice')
    const fastMoveSecond = afterSecond.find((l) => l.leakType === 'fast-move-blunders')
    expect(fastMoveSecond?.events).toHaveLength(0)
    expect(fastMoveSecond?.computedAt).toBe(2000)
  })

  it('does not touch another username profile', async () => {
    const game = makeGame({
      errors: makeErrors({
        events: [makeEvent({ grade: 'blunder', timeSpent: 2, clockBefore: 400 })],
      }),
    })
    await computeLeaksAndPersist(db, 'bob', [game], 1500, 1000)
    await computeLeaksAndPersist(db, 'alice', [makeGame({ errors: makeErrors({ events: [] }) })], 1500, 2000)
    const bobLeaks = await getLeaks(db, 'bob')
    expect(bobLeaks.some((l) => l.leakType === 'fast-move-blunders')).toBe(true)
  })
})
