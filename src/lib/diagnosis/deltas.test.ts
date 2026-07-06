import { describe, expect, it } from 'vitest'
import type { ErrorEvent, GameErrorRecord } from './events'
import { computeDeltas } from './deltas'
import type { GameLeakInput } from './leaks'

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

/** Builds `count` games, each `gameId` unique, with `eventsPerGame` fast-move-blunder events, at endTime `baseEndTime + index`. */
function buildWindow(count: number, eventsPerGame: number, baseEndTime: number): GameLeakInput[] {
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

describe('computeDeltas', () => {
  it('returns empty when there are fewer than two windows of games', () => {
    const games = buildWindow(10, 1, 1000)
    expect(computeDeltas(games, 30)).toEqual([])
  })

  it('reports improvement when the recent window has a lower event rate than the previous window', () => {
    // Previous window (older 30 games, endTime 1000..1029): 2 fast-move-blunder events/game.
    const previous = buildWindow(30, 2, 1000)
    // Current window (newest 30 games, endTime 2000..2029): 1 event/game — halved.
    const current = buildWindow(30, 1, 2000)
    const games = [...previous, ...current]

    const deltas = computeDeltas(games, 30)
    const fastMove = deltas.find((d) => d.leakType === 'fast-move-blunders')

    expect(fastMove).toBeDefined()
    expect(fastMove?.previousRate).toBeCloseTo(2)
    expect(fastMove?.currentRate).toBeCloseTo(1)
    expect(fastMove?.percentChange).toBeCloseTo(0.5)
    expect(fastMove?.direction).toBe('improved')
    expect(fastMove?.windowGames).toBe(30)
  })

  it('reports worsening when the recent window has a higher event rate', () => {
    const previous = buildWindow(30, 1, 1000)
    const current = buildWindow(30, 2, 2000)
    const games = [...previous, ...current]

    const deltas = computeDeltas(games, 30)
    const fastMove = deltas.find((d) => d.leakType === 'fast-move-blunders')

    expect(fastMove).toBeDefined()
    expect(fastMove?.direction).toBe('worsened')
    expect(fastMove?.percentChange).toBeLessThan(0)
  })

  it('reports steady when the rate change is within the noise threshold', () => {
    // 30 events over 30 games vs 29 events over 30 games is a ~3% change — within STEADY_THRESHOLD.
    const previous = buildWindow(30, 1, 1000)
    const current: GameLeakInput[] = buildWindow(30, 1, 2000)
    // Drop one event from the current window so the rate is 29/30 instead of 1.0 (~3.3% change).
    const currentWithFewer = current.map((g, i) =>
      i === 0 ? { ...g, errors: makeErrors({ gameId: g.gameId, events: [] }) } : g,
    )
    const games = [...previous, ...currentWithFewer]

    const deltas = computeDeltas(games, 30)
    const fastMove = deltas.find((d) => d.leakType === 'fast-move-blunders')

    expect(fastMove).toBeDefined()
    expect(fastMove?.direction).toBe('steady')
  })

  it('suppresses a leak type unless both windows independently meet its min-sample gate', () => {
    // Fast-move-blunders min sample is 5 events. Previous window: only 1 event
    // total across 30 games (below gate) -> leak type must not appear at all,
    // even though the current window alone would meet the gate.
    const previous = buildWindow(30, 0, 1000)
    previous[0] = {
      ...previous[0]!,
      errors: makeErrors({ gameId: previous[0]!.gameId, events: [fastMoveBlunderEvent()] }),
    }
    const current = buildWindow(30, 1, 2000) // 30 events, well above gate

    const games = [...previous, ...current]
    const deltas = computeDeltas(games, 30)

    expect(deltas.find((d) => d.leakType === 'fast-move-blunders')).toBeUndefined()
  })

  it('defaults windowSize to 30', () => {
    const previous = buildWindow(30, 2, 1000)
    const current = buildWindow(30, 1, 2000)
    const games = [...previous, ...current]

    const withDefault = computeDeltas(games)
    const withExplicit = computeDeltas(games, 30)
    expect(withDefault).toEqual(withExplicit)
  })

  it('uses games-affected (not event count) as the rate basis for game-gated leaks (5-8)', () => {
    // Conversion failure (#5) gates on games (min sample 4). Build 30 games in
    // each window where every game reaches winP >= 85 sustained but doesn't win.
    function conversionGame(gameId: string, endTime: number): GameLeakInput {
      return makeGame({
        gameId,
        endTime,
        winPAtPeakSustained: 90,
        errors: makeErrors({ gameId, events: [], reachedWinning: true, result: 'resigned' }),
      })
    }
    const previous = Array.from({ length: 30 }, (_, i) => conversionGame(`p-${i}`, 1000 + i))
    const current = Array.from({ length: 15 }, (_, i) => conversionGame(`c-${i}`, 2000 + i))
    // Pad current window with non-conversion-failure games so window size stays 30
    // but only half the games are affected -> rate should be games-affected/gamesInWindow.
    const filler = Array.from({ length: 15 }, (_, i) =>
      makeGame({ gameId: `f-${i}`, endTime: 2100 + i, errors: makeErrors({ gameId: `f-${i}`, result: 'win' }) }),
    )
    const games = [...previous, ...current, ...filler]

    const deltas = computeDeltas(games, 30)
    const conversion = deltas.find((d) => d.leakType === 'conversion-failure')

    expect(conversion).toBeDefined()
    expect(conversion?.previousRate).toBeCloseTo(1) // 30 affected / 30 games
    expect(conversion?.currentRate).toBeCloseTo(0.5) // 15 affected / 30 games
  })
})
