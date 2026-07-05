import { describe, expect, it } from 'vitest'
import type { ErrorEvent, GameErrorRecord } from './events'
import {
  MIN_SAMPLE,
  baseLeakNumber,
  computeBaselineDropPerMove,
  detectLeaks,
  materialSwing,
  resultToWinP,
  type GameLeakInput,
} from './leaks'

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

describe('baseLeakNumber', () => {
  it('maps every leak type to its taxonomy number 1-8', () => {
    expect(baseLeakNumber('fast-move-blunders')).toBe(1)
    expect(baseLeakNumber('time-pressure-errors')).toBe(2)
    expect(baseLeakNumber('hanging-pieces')).toBe(3)
    expect(baseLeakNumber('missed-tactics:fork')).toBe(4)
    expect(baseLeakNumber('conversion-failure')).toBe(5)
    expect(baseLeakNumber('opening-leak:C50')).toBe(6)
    expect(baseLeakNumber('endgame-leak:R-ending')).toBe(7)
    expect(baseLeakNumber('tilt')).toBe(8)
  })
})

describe('detectFastMoveBlunders (leak #1)', () => {
  it('flags a blunder played fast with plenty of clock left', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [makeEvent({ grade: 'blunder', timeSpent: 3, clockBefore: 400 })],
      }),
    })
    const [leak1] = detectLeaks([game])
    expect(leak1?.leakType).toBe('fast-move-blunders')
    expect(leak1?.events).toHaveLength(1)
  })

  it('does not flag a slow blunder', () => {
    const game = makeGame({
      errors: makeErrors({ events: [makeEvent({ grade: 'blunder', timeSpent: 20, clockBefore: 400 })] }),
    })
    const [leak1] = detectLeaks([game])
    expect(leak1?.events).toHaveLength(0)
  })

  it('does not flag a fast blunder made under 25% of base time (that is time pressure, not fast-move)', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [makeEvent({ grade: 'blunder', timeSpent: 3, clockBefore: 100 })],
      }),
    })
    const [leak1] = detectLeaks([game])
    expect(leak1?.events).toHaveLength(0)
  })

  it('does not flag a fast mistake (grade must be blunder)', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [makeEvent({ grade: 'mistake', timeSpent: 3, clockBefore: 400 })],
      }),
    })
    const [leak1] = detectLeaks([game])
    expect(leak1?.events).toHaveLength(0)
  })
})

describe('detectTimePressureErrors (leak #2)', () => {
  it('flags a mistake+ with clockBefore under 10% of base time', () => {
    const game = makeGame({
      errors: makeErrors({ events: [makeEvent({ grade: 'mistake', clockBefore: 50 })] }),
    })
    const [, leak2] = detectLeaks([game])
    expect(leak2?.leakType).toBe('time-pressure-errors')
    expect(leak2?.events).toHaveLength(1)
  })

  it('does not flag an event with plenty of clock left', () => {
    const game = makeGame({
      errors: makeErrors({ events: [makeEvent({ grade: 'mistake', clockBefore: 400 })] }),
    })
    const [, leak2] = detectLeaks([game])
    expect(leak2?.events).toHaveLength(0)
  })

  it('counts a loss on time from a winP >= 50 position', () => {
    const game = makeGame({ lostOnTime: true, winPBeforeTimeout: 60, errors: makeErrors({ result: 'timeout' }) })
    const [, leak2] = detectLeaks([game])
    expect(leak2?.events).toHaveLength(1)
    expect(leak2?.gamesAffected).toBe(1)
  })

  it('does not count a loss on time from a losing position', () => {
    const game = makeGame({ lostOnTime: true, winPBeforeTimeout: 20, errors: makeErrors({ result: 'timeout' }) })
    const [, leak2] = detectLeaks([game])
    expect(leak2?.events).toHaveLength(0)
  })

  it('charges the winP actually forfeited (winPBeforeTimeout), not the inverted 100 - winPBeforeTimeout (ADR-0007/T028)', () => {
    // A timeout from winP 90 (nearly winning) forfeits 90 points of win probability down to the
    // loss result's winP of 0 -- it must cost 90, not the old inverted 100 - 90 = 10.
    const game = makeGame({ lostOnTime: true, winPBeforeTimeout: 90, errors: makeErrors({ result: 'timeout' }) })
    const [, leak2] = detectLeaks([game])
    expect(leak2?.pointsLost).toBe(90)
  })

  it('charges an equal-position timeout (winP 50) the same 50 points either formula would give', () => {
    // winP = 50 is the fixed point where the old inverted formula and the correct one agree --
    // asserting it still holds guards against a future regression that reintroduces the inversion
    // undetected at this value.
    const game = makeGame({ lostOnTime: true, winPBeforeTimeout: 50, errors: makeErrors({ result: 'timeout' }) })
    const [, leak2] = detectLeaks([game])
    expect(leak2?.pointsLost).toBe(50)
  })
})

describe('detectHangingPieces (leak #3)', () => {
  it('flags a blunder whose best reply wins an undefended piece (>=3pts) via a single capture', () => {
    // Rook on d1 captures an undefended bishop on d4 (no black piece attacks d4).
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: '4k3/8/8/8/3b4/8/8/3RK3 w - - 0 1',
            bestLine: ['Rxd4'],
          }),
        ],
      }),
    })
    const [, , leak3] = detectLeaks([game])
    expect(leak3?.leakType).toBe('hanging-pieces')
    expect(leak3?.events).toHaveLength(1)
  })

  it('flags a blunder whose best reply wins an underdefended piece (defender too weak to make the trade even)', () => {
    // Queen on d4 defended only by a pawn on c7 (out of reach after the trade); rook captures the
    // queen (9) and even after losing the rook (5) to the pawn's recapture nets +4 -> underdefended.
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: '4k3/2p5/8/8/3q4/8/8/3RK3 w - - 0 1',
            bestLine: ['Rxd4'],
          }),
        ],
      }),
    })
    const [, , leak3] = detectLeaks([game])
    expect(leak3?.events).toHaveLength(1)
  })

  it('does not flag a blunder whose best reply is a fork (that is leak #4, not #3 — non-capture key move)', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: '4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1',
            bestLine: ['Ne5'],
          }),
        ],
      }),
    })
    const [, , leak3] = detectLeaks([game])
    expect(leak3?.events).toHaveLength(0)
  })

  it('does not flag a defended victim where the trade is even/losing for the attacker (near-miss)', () => {
    // Bishop on d6 defended by two pawns; rook (5) capturing it (3) nets -2, not >=3.
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: '4k3/2p1p3/3b4/8/8/8/8/3RK3 w - - 0 1',
            bestLine: ['Rxd6'],
          }),
        ],
      }),
    })
    const [, , leak3] = detectLeaks([game])
    expect(leak3?.events).toHaveLength(0)
  })

  it('does not flag a non-capture best line (near-miss: no single capture at all)', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1',
            bestLine: ['Kd1'],
          }),
        ],
      }),
    })
    const [, , leak3] = detectLeaks([game])
    expect(leak3?.events).toHaveLength(0)
  })

  it('does not flag a multi-move win where the key move itself is not a capture (near-miss)', () => {
    // Fork sequence: key move Ne5 is a quiet threat, material is only won two moves later.
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: '4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1',
            bestLine: ['Ne5', 'Kd8', 'Nxd7'],
          }),
        ],
      }),
    })
    const [, , leak3] = detectLeaks([game])
    expect(leak3?.events).toHaveLength(0)
  })

  it('does not flag a capture below the 3pt bar (pawn capture)', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: '4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1',
            bestLine: ['Rxd5'],
          }),
        ],
      }),
    })
    const [, , leak3] = detectLeaks([game])
    expect(leak3?.events).toHaveLength(0)
  })

  it('ignores events with an empty best line (no deep-pass data to classify)', () => {
    const game = makeGame({
      errors: makeErrors({ events: [makeEvent({ grade: 'blunder', bestLine: [] })] }),
    })
    const [, , leak3] = detectLeaks([game])
    expect(leak3?.events).toHaveLength(0)
  })
})

describe('detectMissedTactics (leak #4)', () => {
  it('groups missed-tactic events by motif, one candidate per motif', () => {
    const forkGame = makeGame({
      gameId: 'gfork',
      errors: makeErrors({
        gameId: 'gfork',
        events: [
          makeEvent({
            gameId: 'gfork',
            fenBefore: '4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1',
            // Full deep-pass line (fork threat followed through to the actual
            // capture) so this clears the taxonomy's ">=2pts or mate" gate —
            // the key move alone (Ne5) is a threat, not yet a material win.
            bestLine: ['Ne5', 'Kd8', 'Nxd7'],
          }),
        ],
      }),
    })
    const mateGame = makeGame({
      gameId: 'gmate',
      errors: makeErrors({
        gameId: 'gmate',
        events: [
          makeEvent({
            gameId: 'gmate',
            fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
            bestLine: ['Qxf7#'],
          }),
        ],
      }),
    })
    const candidates = detectLeaks([forkGame, mateGame])
    const forkLeak = candidates.find((c) => c.leakType === 'missed-tactics:fork')
    const mateLeak = candidates.find((c) => c.leakType === 'missed-tactics:mate-pattern')
    expect(forkLeak?.events).toHaveLength(1)
    expect(mateLeak?.events).toHaveLength(1)
  })

  it('does not classify a >=20pt positional drop whose best line wins no material (taxonomy gate)', () => {
    // King and rook vs king and rook; the "best line" is a quiet non-capturing
    // king move — no material swing, no mate. Per the taxonomy, leak #4 only
    // covers tactics (best line wins >=2pts or mates); this must never appear
    // under any missed-tactics:* bucket even though it's graded as a blunder.
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            drop: 25,
            fenBefore: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1',
            bestLine: ['Kd1'],
          }),
        ],
      }),
    })
    const candidates = detectLeaks([game])
    const missedTacticsLeaks = candidates.filter((c) => c.leakType.startsWith('missed-tactics:'))
    expect(missedTacticsLeaks.every((leak) => leak.events.length === 0)).toBe(true)
  })

  it('does not classify an event with an empty best line', () => {
    const game = makeGame({
      errors: makeErrors({ events: [makeEvent({ grade: 'blunder', bestLine: [] })] }),
    })
    const candidates = detectLeaks([game])
    const missedTacticsLeaks = candidates.filter((c) => c.leakType.startsWith('missed-tactics:'))
    expect(missedTacticsLeaks.every((leak) => leak.events.length === 0)).toBe(true)
  })

  it('classifies a mate-ending best line as a missed tactic even with zero material swing', () => {
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
            bestLine: ['Qh4#'],
          }),
        ],
      }),
    })
    const candidates = detectLeaks([game])
    const mateLeak = candidates.find((c) => c.leakType === 'missed-tactics:mate-pattern')
    expect(mateLeak?.events).toHaveLength(1)
  })

  it('excludes an event already claimed by leak #3 (hanging pieces) — no double-counting', () => {
    // Same fixture as the leak #3 "undefended piece" test: this event clears leak #4's own
    // tactic gate too (material swing 3 >= 2) and would classify as the material-capture
    // fallback motif, but the taxonomy's disjointness rule means it must appear in #3 only.
    const game = makeGame({
      errors: makeErrors({
        events: [
          makeEvent({
            grade: 'blunder',
            fenBefore: '4k3/8/8/8/3b4/8/8/3RK3 w - - 0 1',
            bestLine: ['Rxd4'],
          }),
        ],
      }),
    })
    const candidates = detectLeaks([game])
    const missedTacticsLeaks = candidates.filter((c) => c.leakType.startsWith('missed-tactics:'))
    expect(missedTacticsLeaks.every((leak) => leak.events.length === 0)).toBe(true)
  })
})

describe('leak #3 / leak #4 disjointness', () => {
  it('no event id (gameId+ply) appears in both hanging-pieces and any missed-tactics:* leak', () => {
    const hangingGame = makeGame({
      gameId: 'ghang',
      errors: makeErrors({
        gameId: 'ghang',
        events: [
          makeEvent({ gameId: 'ghang', ply: 5, fenBefore: '4k3/8/8/8/3b4/8/8/3RK3 w - - 0 1', bestLine: ['Rxd4'] }),
        ],
      }),
    })
    const forkGame = makeGame({
      gameId: 'gfork',
      errors: makeErrors({
        gameId: 'gfork',
        events: [
          makeEvent({
            gameId: 'gfork',
            ply: 7,
            fenBefore: '4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1',
            bestLine: ['Ne5', 'Kd8', 'Nxd7'],
          }),
        ],
      }),
    })
    const candidates = detectLeaks([hangingGame, forkGame])
    const hangingIds = new Set(
      (candidates.find((c) => c.leakType === 'hanging-pieces')?.events ?? []).map(
        (e) => `${e.gameId}:${e.ply}`,
      ),
    )
    const missedTacticIds = new Set(
      candidates
        .filter((c) => c.leakType.startsWith('missed-tactics:'))
        .flatMap((c) => c.events)
        .map((e) => `${e.gameId}:${e.ply}`),
    )
    for (const id of hangingIds) {
      expect(missedTacticIds.has(id)).toBe(false)
    }
    expect(hangingIds.size).toBeGreaterThan(0)
    expect(missedTacticIds.size).toBeGreaterThan(0)
  })
})

describe('materialSwing', () => {
  it('is 0 for an empty best line', () => {
    expect(materialSwing('4k3/8/8/8/8/8/8/4K3 w - - 0 1', [])).toBe(0)
  })

  it('is 0 for a quiet non-capturing move', () => {
    expect(materialSwing('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', ['Kd1'])).toBe(0)
  })

  it('is positive for the mover winning a piece', () => {
    // Knight captures a pawn: mover nets +1.
    expect(materialSwing('4k3/8/8/8/3p4/8/2N5/4K3 w - - 0 1', ['Nxd4'])).toBe(1)
  })

  it('is positive across a multi-move line ending in a rook capture', () => {
    expect(
      materialSwing('4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1', ['Ne5', 'Kd8', 'Nxd7']),
    ).toBeGreaterThanOrEqual(2)
  })
})

describe('detectConversionFailure (leak #5)', () => {
  it('flags a game that reached winning but was not won', () => {
    const game = makeGame({ errors: makeErrors({ reachedWinning: true, result: 'checkmated' }) })
    const candidates = detectLeaks([game])
    const leak5 = candidates.find((c) => c.leakType === 'conversion-failure')
    expect(leak5?.gamesAffected).toBe(1)
  })

  it('does not flag a game that reached winning and was won', () => {
    const game = makeGame({ errors: makeErrors({ reachedWinning: true, result: 'win' }) })
    const candidates = detectLeaks([game])
    const leak5 = candidates.find((c) => c.leakType === 'conversion-failure')
    expect(leak5?.gamesAffected).toBe(0)
  })

  it('does not flag a game that never reached winning', () => {
    const game = makeGame({ errors: makeErrors({ reachedWinning: false, result: 'checkmated' }) })
    const candidates = detectLeaks([game])
    const leak5 = candidates.find((c) => c.leakType === 'conversion-failure')
    expect(leak5?.gamesAffected).toBe(0)
  })

  it('scores pointsLost as winP forfeited (winPAtPeakSustained - resultToWinP(result)), ADR-0007', () => {
    // Reached 90% win probability, then lost outright (winP of a loss = 0): forfeited 90 points.
    const game = makeGame({
      winPAtPeakSustained: 90,
      errors: makeErrors({ reachedWinning: true, result: 'checkmated' }),
    })
    const candidates = detectLeaks([game])
    const leak5 = candidates.find((c) => c.leakType === 'conversion-failure')
    expect(leak5?.pointsLost).toBe(90)
  })

  it('scores a drawn conversion failure as forfeiting winP down to 50 (draw), not 0', () => {
    const game = makeGame({
      winPAtPeakSustained: 90,
      errors: makeErrors({ reachedWinning: true, result: 'agreed' }),
    })
    const candidates = detectLeaks([game])
    const leak5 = candidates.find((c) => c.leakType === 'conversion-failure')
    expect(leak5?.pointsLost).toBe(40)
  })

  it('scores 0 (not negative/undefined) when winPAtPeakSustained is missing (conservative)', () => {
    const game = makeGame({ errors: makeErrors({ reachedWinning: true, result: 'checkmated' }) })
    const candidates = detectLeaks([game])
    const leak5 = candidates.find((c) => c.leakType === 'conversion-failure')
    expect(leak5?.pointsLost).toBe(0)
  })
})

describe('detectOpeningLeaks (leak #6)', () => {
  function ecoGames(count: number, opts: { winPAtPly20?: number; result?: string } = {}): GameLeakInput[] {
    return Array.from({ length: count }, (_, i) =>
      makeGame({
        gameId: `g${i}`,
        eco: 'C50',
        winPAtPly20: opts.winPAtPly20,
        errors: makeErrors({ gameId: `g${i}`, result: opts.result ?? 'checkmated' }),
      }),
    )
  }

  it('flags an ECO family with >=5 games and low avg winP at ply 20', () => {
    const games = ecoGames(5, { winPAtPly20: 30 })
    const candidates = detectLeaks(games)
    const leak6 = candidates.find((c) => c.leakType === 'opening-leak:C50')
    expect(leak6?.gamesAffected).toBe(5)
  })

  it('flags an ECO family with >=5 games and a low score even if winP signal is fine', () => {
    const games = ecoGames(5, { winPAtPly20: 70, result: 'checkmated' })
    const candidates = detectLeaks(games)
    const leak6 = candidates.find((c) => c.leakType === 'opening-leak:C50')
    expect(leak6?.gamesAffected).toBe(5)
  })

  it('does not flag a family below the 5-game minimum', () => {
    const games = ecoGames(4, { winPAtPly20: 10 })
    const candidates = detectLeaks(games)
    const leak6 = candidates.find((c) => c.leakType === 'opening-leak:C50')
    expect(leak6).toBeUndefined()
  })

  it('does not flag a family with good winP and good score', () => {
    const games = ecoGames(5, { winPAtPly20: 70, result: 'win' })
    const candidates = detectLeaks(games)
    const leak6 = candidates.find((c) => c.leakType === 'opening-leak:C50')
    expect(leak6).toBeUndefined()
  })

  it('scores pointsLost per game as max(0, 50 - winPAtPly20), ADR-0007', () => {
    const games = ecoGames(5, { winPAtPly20: 30 })
    const candidates = detectLeaks(games)
    const leak6 = candidates.find((c) => c.leakType === 'opening-leak:C50')
    // Each of the 5 games forfeits 50 - 30 = 20 points -> 100 total.
    expect(leak6?.pointsLost).toBe(100)
  })

  it('scores 0 per game for a family triggered only by the score clause with a fine winP-at-20', () => {
    const games = ecoGames(5, { winPAtPly20: 70, result: 'checkmated' })
    const candidates = detectLeaks(games)
    const leak6 = candidates.find((c) => c.leakType === 'opening-leak:C50')
    expect(leak6?.pointsLost).toBe(0)
  })
})

describe('detectEndgameLeaks (leak #7)', () => {
  it('flags an endgame entered winning but not won, grouped by material signature', () => {
    const game = makeGame({
      winPAtEndgameEntry: 70,
      endgameEntryMaterialSignature: 'R-ending',
      errors: makeErrors({
        result: 'checkmated',
        events: [makeEvent({ phase: 'endgame', materialSignature: 'R-ending' })],
      }),
    })
    const candidates = detectLeaks([game])
    const leak7 = candidates.find((c) => c.leakType === 'endgame-leak:R-ending')
    expect(leak7?.gamesAffected).toBe(1)
  })

  it('does not flag when the game was won', () => {
    const game = makeGame({
      winPAtEndgameEntry: 70,
      endgameEntryMaterialSignature: 'R-ending',
      errors: makeErrors({
        result: 'win',
        events: [makeEvent({ phase: 'endgame', materialSignature: 'R-ending' })],
      }),
    })
    const candidates = detectLeaks([game])
    const leak7 = candidates.find((c) => c.leakType === 'endgame-leak:R-ending')
    expect(leak7).toBeUndefined()
  })

  it('does not flag without a winPAtEndgameEntry signal (conservative exclusion)', () => {
    const game = makeGame({
      endgameEntryMaterialSignature: 'R-ending',
      errors: makeErrors({
        result: 'checkmated',
        events: [makeEvent({ phase: 'endgame', materialSignature: 'R-ending' })],
      }),
    })
    const candidates = detectLeaks([game])
    const leak7 = candidates.find((c) => c.leakType === 'endgame-leak:R-ending')
    expect(leak7).toBeUndefined()
  })

  it('does not flag without an endgameEntryMaterialSignature signal (conservative exclusion)', () => {
    const game = makeGame({
      winPAtEndgameEntry: 70,
      errors: makeErrors({
        result: 'checkmated',
        events: [makeEvent({ phase: 'endgame', materialSignature: 'R-ending' })],
      }),
    })
    const candidates = detectLeaks([game])
    const leak7 = candidates.find((c) => c.leakType === 'endgame-leak:R-ending')
    expect(leak7).toBeUndefined()
  })

  it('does not flag an endgame entered losing', () => {
    const game = makeGame({
      winPAtEndgameEntry: 30,
      endgameEntryMaterialSignature: 'R-ending',
      errors: makeErrors({
        result: 'checkmated',
        events: [makeEvent({ phase: 'endgame', materialSignature: 'R-ending' })],
      }),
    })
    const candidates = detectLeaks([game])
    const leak7 = candidates.find((c) => c.leakType === 'endgame-leak:R-ending')
    expect(leak7).toBeUndefined()
  })

  it('flags an endgame conversion failure with no endgame-phase error event (game-level rule, no event required)', () => {
    // No mistake/blunder ever recorded in the endgame — the player just failed to find the win.
    const game = makeGame({
      winPAtEndgameEntry: 70,
      endgameEntryMaterialSignature: 'Q-ending',
      errors: makeErrors({ result: 'agreed', events: [] }),
    })
    const candidates = detectLeaks([game])
    const leak7 = candidates.find((c) => c.leakType === 'endgame-leak:Q-ending')
    expect(leak7?.gamesAffected).toBe(1)
    expect(leak7?.pointsLost).toBe(20) // 70 - resultToWinP('agreed'=draw=50) = 20
  })

  it('scores pointsLost as winP forfeited (winPAtEndgameEntry - resultToWinP(result)), ADR-0007', () => {
    const game = makeGame({
      winPAtEndgameEntry: 80,
      endgameEntryMaterialSignature: 'R-ending',
      errors: makeErrors({
        result: 'checkmated',
        events: [makeEvent({ phase: 'endgame', materialSignature: 'R-ending' })],
      }),
    })
    const candidates = detectLeaks([game])
    const leak7 = candidates.find((c) => c.leakType === 'endgame-leak:R-ending')
    expect(leak7?.pointsLost).toBe(80)
  })
})

describe('computeBaselineDropPerMove', () => {
  it('averages acplEquivalent across non-tilt games', () => {
    const games = [
      makeGame({ gameId: 'g1', errors: makeErrors({ gameId: 'g1', acplEquivalent: 4 }) }),
      makeGame({ gameId: 'g2', errors: makeErrors({ gameId: 'g2', acplEquivalent: 6 }) }),
      makeGame({
        gameId: 'g3',
        errors: makeErrors({ gameId: 'g3', acplEquivalent: 100, startedWithinMinutesOfPreviousLoss: true }),
      }),
    ]
    expect(computeBaselineDropPerMove(games)).toBe(5)
  })

  it('returns 0 when there are no non-tilt games', () => {
    const games = [
      makeGame({ errors: makeErrors({ startedWithinMinutesOfPreviousLoss: true }) }),
    ]
    expect(computeBaselineDropPerMove(games)).toBe(0)
  })
})

describe('detectTilt (leak #8)', () => {
  it('flags a tilt-window game with drop >= 1.5x baseline', () => {
    const baselineGames = Array.from({ length: 3 }, (_, i) =>
      makeGame({ gameId: `base${i}`, errors: makeErrors({ gameId: `base${i}`, acplEquivalent: 4 }) }),
    )
    const tiltGame = makeGame({
      gameId: 'tilt1',
      errors: makeErrors({
        gameId: 'tilt1',
        acplEquivalent: 10,
        startedWithinMinutesOfPreviousLoss: true,
      }),
    })
    const candidates = detectLeaks([...baselineGames, tiltGame])
    const leak8 = candidates.find((c) => c.leakType === 'tilt')
    expect(leak8?.gamesAffected).toBe(1)
  })

  it('does not flag a tilt-window game below the 1.5x baseline multiplier', () => {
    const baselineGames = Array.from({ length: 3 }, (_, i) =>
      makeGame({ gameId: `base${i}`, errors: makeErrors({ gameId: `base${i}`, acplEquivalent: 4 }) }),
    )
    const tiltGame = makeGame({
      gameId: 'tilt1',
      errors: makeErrors({
        gameId: 'tilt1',
        acplEquivalent: 5,
        startedWithinMinutesOfPreviousLoss: true,
      }),
    })
    const candidates = detectLeaks([...baselineGames, tiltGame])
    const leak8 = candidates.find((c) => c.leakType === 'tilt')
    expect(leak8?.gamesAffected).toBe(0)
  })
})

describe('MIN_SAMPLE gates match the taxonomy table', () => {
  it('has the documented minimums for each base leak number', () => {
    expect(MIN_SAMPLE).toEqual({ 1: 5, 2: 5, 3: 5, 4: 4, 5: 4, 6: 5, 7: 4, 8: 8 })
  })
})

describe('resultToWinP (ADR-0007)', () => {
  it('maps win to 100', () => {
    expect(resultToWinP('win')).toBe(100)
  })

  it('maps draw enums to 50', () => {
    expect(resultToWinP('stalemate')).toBe(50)
    expect(resultToWinP('agreed')).toBe(50)
    expect(resultToWinP('repetition')).toBe(50)
    expect(resultToWinP('insufficient')).toBe(50)
  })

  it('maps the 50-move-rule draw code to 50 (re-review minor 3)', () => {
    expect(resultToWinP('50move')).toBe(50)
  })

  it('maps loss enums to 0', () => {
    expect(resultToWinP('checkmated')).toBe(0)
    expect(resultToWinP('timeout')).toBe(0)
    expect(resultToWinP('resigned')).toBe(0)
    expect(resultToWinP('abandoned')).toBe(0)
  })
})

describe('determinism', () => {
  it('produces identical output for identical input', () => {
    const games = [
      makeGame({
        gameId: 'g1',
        eco: 'B01',
        winPAtPly20: 20,
        winPAtEndgameEntry: 70,
        endgameEntryMaterialSignature: 'Q-ending',
        winPAtPeakSustained: 90,
        errors: makeErrors({
          gameId: 'g1',
          reachedWinning: true,
          result: 'checkmated',
          events: [
            makeEvent({ gameId: 'g1', grade: 'blunder', timeSpent: 2, clockBefore: 400 }),
            makeEvent({ gameId: 'g1', phase: 'endgame', materialSignature: 'Q-ending' }),
          ],
        }),
      }),
    ]
    const first = detectLeaks(games)
    const second = detectLeaks(games)
    expect(first).toEqual(second)
  })
})
