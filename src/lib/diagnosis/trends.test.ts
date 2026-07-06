import { describe, expect, it } from 'vitest'
import type { ErrorEvent, GameErrorRecord } from './events'
import type { GameLeakInput } from './leaks'
import { computeTrend, MIN_TREND_BUCKETS, trendDirection } from './trends'

const BASE_SECS = 600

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
    baseSecs: BASE_SECS,
    lostOnTime: false,
    errors: makeErrors(),
    ...overrides,
  }
}

/** Fast-move-blunder event: blunder, <10s, clock well above the 25% floor. */
function fastMoveBlunderEvent(): ErrorEvent {
  return makeEvent({ grade: 'blunder', timeSpent: 3, clockBefore: BASE_SECS * 0.9 })
}

/** Builds `count` games with `eventsPerGame` fast-move-blunder events each, endTime `baseEndTime + index`. */
function buildBucket(count: number, eventsPerGame: number, baseEndTime: number): GameLeakInput[] {
  const games: GameLeakInput[] = []
  for (let i = 0; i < count; i++) {
    const gameId = `g-${baseEndTime}-${i}`
    const events = Array.from({ length: eventsPerGame }, (_, j) => ({
      ...fastMoveBlunderEvent(),
      gameId,
      ply: 10 + j,
    }))
    games.push(
      makeGame({
        gameId,
        endTime: baseEndTime + i,
        errors: makeErrors({ gameId, events }),
      }),
    )
  }
  return games
}

describe('computeTrend', () => {
  it('returns empty when there is less than one full bucket of games', () => {
    const games = buildBucket(5, 1, 1000)
    expect(computeTrend(games, 'fast-move-blunders', 10)).toEqual([])
  })

  it('buckets non-overlapping trailing windows, oldest-first, dropping a leftover remainder', () => {
    // 25 games, bucketSize 10 -> 2 complete buckets (20 games), 5 oldest games dropped.
    const oldest = buildBucket(5, 5, 1000) // would be a 3rd (incomplete) bucket if kept
    const older = buildBucket(10, 2, 2000) // 2 events/game
    const newer = buildBucket(10, 1, 3000) // 1 event/game
    const games = [...oldest, ...older, ...newer]

    const buckets = computeTrend(games, 'fast-move-blunders', 10)

    expect(buckets).toHaveLength(2)
    expect(buckets[0]?.rate).toBeCloseTo(2) // older bucket first (chronological order)
    expect(buckets[1]?.rate).toBeCloseTo(1)
    expect(buckets[0]?.bucketStartDate).toBe(2000)
    expect(buckets[1]?.bucketStartDate).toBe(3000)
  })

  it('reports rate 0 for a bucket with no events of that leak type', () => {
    const games = buildBucket(10, 0, 1000)
    const buckets = computeTrend(games, 'fast-move-blunders', 10)
    expect(buckets).toHaveLength(1)
    expect(buckets[0]?.rate).toBe(0)
  })

  it('defaults bucketSize to 10', () => {
    const games = buildBucket(10, 1, 1000)
    const withDefault = computeTrend(games, 'fast-move-blunders')
    const withExplicit = computeTrend(games, 'fast-move-blunders', 10)
    expect(withDefault).toEqual(withExplicit)
  })

  it('uses games-affected as the rate basis for game-gated leaks (5-8)', () => {
    function conversionGame(gameId: string, endTime: number): GameLeakInput {
      return makeGame({
        gameId,
        endTime,
        winPAtPeakSustained: 90,
        errors: makeErrors({ gameId, events: [], reachedWinning: true, result: 'resigned' }),
      })
    }
    const affected = Array.from({ length: 5 }, (_, i) => conversionGame(`c-${i}`, 1000 + i))
    const filler = Array.from({ length: 5 }, (_, i) =>
      makeGame({ gameId: `f-${i}`, endTime: 1010 + i, errors: makeErrors({ gameId: `f-${i}`, result: 'win' }) }),
    )
    const games = [...affected, ...filler]

    const buckets = computeTrend(games, 'conversion-failure', 10)
    expect(buckets).toHaveLength(1)
    expect(buckets[0]?.rate).toBeCloseTo(0.5) // 5 affected / 10 games
  })

  it('handles a leakType absent from a bucket entirely (rate 0, not thrown)', () => {
    const games = buildBucket(10, 0, 1000)
    const buckets = computeTrend(games, 'hanging-pieces', 10)
    expect(buckets).toHaveLength(1)
    expect(buckets[0]?.rate).toBe(0)
  })
})

describe('trendDirection', () => {
  it('returns undefined below MIN_TREND_BUCKETS', () => {
    const buckets = [
      { bucketStartDate: 1, rate: 2 },
      { bucketStartDate: 2, rate: 1 },
    ]
    expect(buckets.length).toBeLessThan(MIN_TREND_BUCKETS)
    expect(trendDirection(buckets)).toBeUndefined()
  })

  it('reports improving when the rate drops from first to last bucket', () => {
    const buckets = [
      { bucketStartDate: 1, rate: 2 },
      { bucketStartDate: 2, rate: 1.5 },
      { bucketStartDate: 3, rate: 1 },
    ]
    expect(trendDirection(buckets)).toBe('improving')
  })

  it('reports worsening when the rate rises from first to last bucket', () => {
    const buckets = [
      { bucketStartDate: 1, rate: 1 },
      { bucketStartDate: 2, rate: 1.5 },
      { bucketStartDate: 3, rate: 2 },
    ]
    expect(trendDirection(buckets)).toBe('worsening')
  })

  it('reports steady when the change is within the noise threshold', () => {
    const buckets = [
      { bucketStartDate: 1, rate: 1 },
      { bucketStartDate: 2, rate: 1 },
      { bucketStartDate: 3, rate: 0.98 },
    ]
    expect(trendDirection(buckets)).toBe('steady')
  })

  it('treats a zero-to-zero series as steady, and zero-to-nonzero as worsening', () => {
    const steady = [
      { bucketStartDate: 1, rate: 0 },
      { bucketStartDate: 2, rate: 0 },
      { bucketStartDate: 3, rate: 0 },
    ]
    expect(trendDirection(steady)).toBe('steady')

    const worsening = [
      { bucketStartDate: 1, rate: 0 },
      { bucketStartDate: 2, rate: 0 },
      { bucketStartDate: 3, rate: 1 },
    ]
    expect(trendDirection(worsening)).toBe('worsening')
  })
})
