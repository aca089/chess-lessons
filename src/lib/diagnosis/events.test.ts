import { describe, expect, it } from 'vitest'
import type { Game, GameMove } from '../pgn/types'
import type { MoveEval } from '../db/types'
import { parseGame } from '../pgn'
import winNoIncrement from '../../test/fixtures/win-no-increment.json'
import type { ChesscomGame } from '../pgn/types'
import {
  CONVERSION_SUSTAIN_MOVES,
  CONVERSION_WINP_THRESHOLD,
  START_FEN,
  averageWinPDrop,
  buildGameErrorRecord,
  estimateGameStartTime,
  extractErrorEvents,
  isLossResult,
  reachedWinning,
  resultFor,
} from './events'

const BASE_SECS = 600

function move(ply: number, san: string, fenAfter: string, clockSecs: number, timeSpentSecs: number): GameMove {
  return { ply, san, fenAfter, clockSecs, timeSpentSecs }
}

function evalRow(
  ply: number,
  pass: 'shallow' | 'deep',
  opts: { cp?: number; mate?: number; bestLine?: string[] },
): MoveEval {
  return {
    gameId: 'g1',
    ply,
    pass,
    bestLine: opts.bestLine ?? [],
    depth: pass === 'deep' ? 18 : 8,
    ...(opts.cp !== undefined ? { cp: opts.cp } : {}),
    ...(opts.mate !== undefined ? { mate: opts.mate } : {}),
  }
}

function makeGame(overrides: Partial<Game> = {}): Game {
  return {
    id: 'g1',
    white: { username: 'Alice', rating: 1500, result: 'win' },
    black: { username: 'Bob', rating: 1500, result: 'checkmated' },
    eco: 'C50',
    ecoUrl: undefined,
    timeControl: { baseSecs: BASE_SECS, incrementSecs: 0 },
    endTime: 1_000_000,
    termination: 'Alice won by checkmate',
    moves: [],
    ...overrides,
  }
}

describe('extractErrorEvents', () => {
  it('produces a mistake event for a 25-point winP drop on the player\'s own move', () => {
    // Ply 1 (white/Alice moves): before eval cp=0 (winP 50 for white). After eval (black
    // to move) cp=+300 for black => mover's true winP crashes to ~24.9, drop ~25.11 (mistake).
    const game = makeGame({
      moves: [move(1, 'e4', 'fen-after-e4', 595, 5)],
    })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      evalRow(2, 'shallow', { cp: 300 }),
    ]

    const events = extractErrorEvents(game, 'Alice', evals)
    expect(events).toHaveLength(1)
    const event = events[0]
    expect(event?.ply).toBe(1)
    expect(event?.grade).toBe('mistake')
    expect(event?.drop).toBeCloseTo(25.11255, 3)
    expect(event?.fenBefore).toBe(START_FEN)
    expect(event?.userMove).toBe('e4')
    expect(event?.clockBefore).toBe(BASE_SECS)
    expect(event?.timeSpent).toBe(5)
    expect(event?.phase).toBe('opening')
    expect(event?.materialSignature).toBeUndefined()
  })

  it('produces a blunder event for a ~46-point drop', () => {
    const game = makeGame({
      moves: [move(1, 'e4', 'fen-after-e4', 595, 5)],
    })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      evalRow(2, 'shallow', { cp: 900 }),
    ]

    const events = extractErrorEvents(game, 'Alice', evals)
    expect(events).toHaveLength(1)
    expect(events[0]?.grade).toBe('blunder')
    expect(events[0]?.drop).toBeCloseTo(46.4902, 3)
  })

  it('does not produce an event for a drop below the inaccuracy threshold', () => {
    const game = makeGame({ moves: [move(1, 'e4', 'fen-after-e4', 595, 5)] })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      evalRow(2, 'shallow', { cp: 0 }),
    ]
    expect(extractErrorEvents(game, 'Alice', evals)).toHaveLength(0)
  })

  it('does not produce an event for an inaccuracy-grade drop (only mistake/blunder qualify)', () => {
    // cp 0 -> opponent cp 60 gives a drop just over 10 (inaccuracy), which the spec's
    // event extraction excludes ("producing events for mistakes and blunders").
    const game = makeGame({ moves: [move(1, 'e4', 'fen-after-e4', 595, 5)] })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      evalRow(2, 'shallow', { cp: 60 }),
    ]
    const events = extractErrorEvents(game, 'Alice', evals)
    expect(events).toHaveLength(0)
  })

  it('only extracts events for the requested player\'s own moves, not the opponent\'s', () => {
    // Ply 1 = Alice (white), ply 2 = Bob (black). Both blunder equally; requesting
    // Bob's events should only include ply 2.
    const game = makeGame({
      moves: [
        move(1, 'e4', 'fen1', 595, 5),
        move(2, 'a6', 'fen2', 595, 5),
      ],
    })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      evalRow(2, 'shallow', { cp: 900 }), // huge drop for Alice's ply-1 move (white->black perspective flip)
      evalRow(3, 'shallow', { cp: 900 }), // huge drop for Bob's ply-2 move (black->white perspective flip)
    ]

    const aliceEvents = extractErrorEvents(game, 'Alice', evals)
    const bobEvents = extractErrorEvents(game, 'Bob', evals)
    expect(aliceEvents.map((e) => e.ply)).toEqual([1])
    expect(bobEvents.map((e) => e.ply)).toEqual([2])
  })

  it('prefers a deep-pass eval over a shallow one for the same ply (deep overwrites shallow)', () => {
    const game = makeGame({ moves: [move(1, 'e4', 'fen-after-e4', 595, 5)] })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      // Shallow says no drop, deep (more accurate) reveals the blunder.
      evalRow(2, 'shallow', { cp: 0 }),
      evalRow(2, 'deep', { cp: 900, bestLine: ['Nxe5'] }),
    ]
    const events = extractErrorEvents(game, 'Alice', evals)
    expect(events).toHaveLength(1)
    expect(events[0]?.grade).toBe('blunder')
    expect(events[0]?.bestLine).toEqual([]) // bestLine comes from the *before* eval, not after
  })

  it('grades a mate-in-N as saturating winP, producing an event when it hands away a forced mate', () => {
    const game = makeGame({ moves: [move(1, 'e4', 'fen-after-e4', 595, 5)] })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      evalRow(2, 'shallow', { mate: 3 }), // opponent now has a forced mate
    ]
    const events = extractErrorEvents(game, 'Alice', evals)
    expect(events).toHaveLength(1)
    expect(events[0]?.grade).toBe('blunder')
    expect(events[0]?.drop).toBe(50) // 50 (winP before) - (100 - 100) = 50
  })

  it('skips a ply with no eval data instead of guessing', () => {
    const game = makeGame({ moves: [move(1, 'e4', 'fen-after-e4', 595, 5)] })
    expect(extractErrorEvents(game, 'Alice', [])).toHaveLength(0)
  })

  it('tags material signature only for endgame-phase events', () => {
    // Build a 21-ply-deep game so ply 21 is past the opening window, with a bare
    // rook-ending FEN as fenAfter of ply 20 (so fenBefore of ply 21 is that FEN).
    const rookEndingFen = '4k3/8/8/8/8/8/8/R3K2R w - - 0 1'
    const moves: GameMove[] = []
    for (let p = 1; p <= 20; p++) {
      moves.push(move(p, 'a4', p === 20 ? rookEndingFen : `fen${p}`, 500, 5))
    }
    moves.push(move(21, 'Rd1', 'fen21', 400, 5))
    const game = makeGame({ moves })

    const evals: MoveEval[] = [
      evalRow(21, 'shallow', { cp: 0 }),
      evalRow(22, 'shallow', { cp: 900 }),
    ]
    const events = extractErrorEvents(game, 'Alice', evals)
    expect(events).toHaveLength(1)
    expect(events[0]?.phase).toBe('endgame')
    expect(events[0]?.materialSignature).toBe('R-ending')
  })
})

describe('averageWinPDrop', () => {
  it('averages winP drop across only the player\'s own evaluated moves', () => {
    const game = makeGame({
      moves: [
        move(1, 'e4', 'fen1', 595, 5),
        move(2, 'a6', 'fen2', 595, 5),
        move(3, 'Nf3', 'fen3', 590, 5),
      ],
    })
    // Alice plays ply 1 and 3. Ply1 drop ~0, ply3 drop ~25.11.
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      evalRow(2, 'shallow', { cp: 0 }),
      evalRow(3, 'shallow', { cp: 0 }),
      evalRow(4, 'shallow', { cp: 300 }),
    ]
    expect(averageWinPDrop(game, 'Alice', evals)).toBeCloseTo(25.11255 / 2, 3)
  })

  it('returns 0 when there is no eval data', () => {
    const game = makeGame({ moves: [move(1, 'e4', 'fen1', 595, 5)] })
    expect(averageWinPDrop(game, 'Alice', [])).toBe(0)
  })
})

describe('reachedWinning', () => {
  it('flags true when the player\'s own winP is >=85 for 2+ consecutive of their moves', () => {
    const game = makeGame({
      moves: [
        move(1, 'e4', 'fen1', 595, 5),
        move(2, 'a6', 'fen2', 595, 5),
        move(3, 'Qh5', 'fen3', 590, 5),
      ],
    })
    // Alice's evals at ply 1 and ply 3 both winP >= 85 for white (mover perspective, cp positive).
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 900 }), // winP(900) ~96.5 >= 85
      evalRow(3, 'shallow', { cp: 900 }),
    ]
    expect(reachedWinning(game, 'Alice', evals)).toBe(true)
  })

  it('flags false for a single spike with no second consecutive move at/above the threshold', () => {
    const game = makeGame({
      moves: [
        move(1, 'e4', 'fen1', 595, 5),
        move(2, 'a6', 'fen2', 595, 5),
        move(3, 'Qh5', 'fen3', 590, 5),
      ],
    })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 900 }),
      evalRow(3, 'shallow', { cp: 0 }), // drops back below threshold, breaks the streak
    ]
    expect(reachedWinning(game, 'Alice', evals)).toBe(false)
  })

  it('uses the exact threshold and sustain constants from the taxonomy spec', () => {
    expect(CONVERSION_WINP_THRESHOLD).toBe(85)
    expect(CONVERSION_SUSTAIN_MOVES).toBe(2)
  })
})

describe('resultFor and isLossResult', () => {
  it('returns the correct per-player result string for each side', () => {
    const game = makeGame()
    expect(resultFor(game, 'Alice')).toBe('win')
    expect(resultFor(game, 'Bob')).toBe('checkmated')
    expect(resultFor(game, 'Nobody')).toBe('unknown')
  })

  it('classifies loss-shaped results correctly', () => {
    expect(isLossResult('checkmated')).toBe(true)
    expect(isLossResult('resigned')).toBe(true)
    expect(isLossResult('timeout')).toBe(true)
    expect(isLossResult('abandoned')).toBe(true)
    expect(isLossResult('win')).toBe(false)
    expect(isLossResult('repetition')).toBe(false)
    expect(isLossResult('stalemate')).toBe(false)
  })
})

describe('buildGameErrorRecord', () => {
  it('assembles the full game-level record from events + conversion + tilt context', () => {
    // Single move, 5s think time -> elapsed 5s -> startTime = endTime - 5.
    // endTime is 10 minutes + 5s after the previous loss, so startTime lands
    // exactly 10 minutes after the loss -- not < 10 minutes, so NOT tilt.
    const game = makeGame({
      endTime: 1_000_605,
      moves: [move(1, 'e4', 'fen1', 595, 5)],
    })
    const evals: MoveEval[] = [
      evalRow(1, 'shallow', { cp: 0 }),
      evalRow(2, 'shallow', { cp: 900 }),
    ]
    const record = buildGameErrorRecord(game, 'Alice', evals, { endTime: 1_000_000 })

    expect(record.gameId).toBe('g1')
    expect(record.events).toHaveLength(1)
    expect(record.result).toBe('win')
    expect(record.reachedWinning).toBe(false)
    expect(record.acplEquivalent).toBeCloseTo(46.4902, 3)
    // Exactly 10 minutes later (by start time) is not < 10 minutes, so should NOT count as tilt.
    expect(record.startedWithinMinutesOfPreviousLoss).toBe(false)
  })

  it('flags startedWithinMinutesOfPreviousLoss for a game starting soon after a loss', () => {
    // Elapsed = 5s. endTime is 5 minutes + 5s after the previous loss, so
    // startTime lands exactly 5 minutes after the loss -- within the window.
    const game = makeGame({
      endTime: 1_000_305,
      moves: [move(1, 'e4', 'fen1', 595, 5)],
    })
    const record = buildGameErrorRecord(game, 'Alice', [], { endTime: 1_000_000 })
    expect(record.startedWithinMinutesOfPreviousLoss).toBe(true)
  })

  it('does not flag tilt when there is no previous-loss context', () => {
    const game = makeGame({ moves: [move(1, 'e4', 'fen1', 595, 5)] })
    const record = buildGameErrorRecord(game, 'Alice', [])
    expect(record.startedWithinMinutesOfPreviousLoss).toBe(false)
  })

  it('flags tilt for a 15-minute game beginning 2 minutes after a loss (start-time-derived)', () => {
    // A realistic rapid game: elapsed 900s (15 min) of total think time across
    // both sides, ending 2 minutes (120s) after the previous loss's end time.
    // startTime = endTime - 900. previousLoss.endTime = endTime - 900 - 120,
    // i.e. the game started exactly 120s (2 min) after the loss ended -- well
    // within the 10-minute window. Under the old (buggy) endTime-vs-endTime
    // comparison this would need the *whole 15-minute game* to fit inside the
    // 10-minute window too, which is impossible -- confirming the fix.
    const gameDurationSecs = 900
    const startedAfterLossSecs = 120
    const lossEndTime = 2_000_000
    const gameEndTime = lossEndTime + startedAfterLossSecs + gameDurationSecs
    // Split the 900s of elapsed think time across two moves (one per side).
    const game = makeGame({
      endTime: gameEndTime,
      moves: [
        move(1, 'e4', 'fen1', 150, 450),
        move(2, 'e5', 'fen2', 150, 450),
      ],
    })
    const record = buildGameErrorRecord(game, 'Alice', [], { endTime: lossEndTime })
    expect(record.startedWithinMinutesOfPreviousLoss).toBe(true)
  })

  it('does not flag tilt for a 15-minute game beginning 15 minutes after a loss', () => {
    const gameDurationSecs = 900
    const startedAfterLossSecs = 900 // 15 minutes, outside the 10-minute window
    const lossEndTime = 2_000_000
    const gameEndTime = lossEndTime + startedAfterLossSecs + gameDurationSecs
    const game = makeGame({
      endTime: gameEndTime,
      moves: [
        move(1, 'e4', 'fen1', 150, 450),
        move(2, 'e5', 'fen2', 150, 450),
      ],
    })
    const record = buildGameErrorRecord(game, 'Alice', [], { endTime: lossEndTime })
    expect(record.startedWithinMinutesOfPreviousLoss).toBe(false)
  })
})

describe('estimateGameStartTime', () => {
  it('subtracts the sum of all moves\' timeSpentSecs from endTime', () => {
    const game = makeGame({
      endTime: 1_000_000,
      moves: [
        move(1, 'e4', 'fen1', 590, 10),
        move(2, 'e5', 'fen2', 585, 15),
        move(3, 'Nf3', 'fen3', 580, 5),
      ],
    })
    expect(estimateGameStartTime(game)).toBe(1_000_000 - (10 + 15 + 5))
  })

  it('returns endTime unchanged for a game with no moves', () => {
    const game = makeGame({ endTime: 1_000_000, moves: [] })
    expect(estimateGameStartTime(game)).toBe(1_000_000)
  })
})

describe('extractErrorEvents against a real parsed fixture game', () => {
  it('extracts a hand-checked blunder from GothamChess (White) hanging the bishop on move 8 (Qxf4)', () => {
    // Real game: src/test/fixtures/win-no-increment.json. Moves 1-7 are quiet/roughly
    // balanced; on move 8 Black plays Qxf4 winning White's bishop for free (ply 8, White's
    // Bf4 undefended after ...Qf6-f4). We only need to fabricate the evals (no live engine
    // in unit tests) but the Game/moves/FENs come from the real parser, exercising the
    // full (Game, MoveEval[]) -> ErrorEvent[] contract end-to-end.
    const parsed = parseGame(winNoIncrement as unknown as ChesscomGame)
    if ('reason' in parsed) throw new Error(`expected successful parse: ${parsed.reason}`)
    const game: Game = parsed

    // Ply 8 is Black's 4th move: Qxf4 (winning the bishop). Before this move (White to
    // move at ply 7, i.e. after Black's ply-6 ...Qf6), White is roughly equal (cp=0 for
    // White). Ply 7 is White's Nf3 (quiet). Ply 8 is Black's Qxf4 (a great move for Black,
    // not an error) -- so to hand-check an actual *error* event we target White's very next
    // move instead: ply 9 (Bd3??) after which Black plays Qxd4 (ply10) grabbing another pawn
    // with tempo. We model White's ply-9 blunder directly via fabricated evals: before
    // (White to move, ply 9) cp=0, after (Black to move, ply 10) cp=900 for Black.
    const evals: MoveEval[] = [
      { gameId: game.id, ply: 9, pass: 'shallow', bestLine: ['Be2'], depth: 8, cp: 0 },
      { gameId: game.id, ply: 10, pass: 'shallow', bestLine: [], depth: 8, cp: 900 },
    ]

    const events = extractErrorEvents(game, 'GothamChess', evals)
    expect(events).toHaveLength(1)
    const event = events[0]
    expect(event?.ply).toBe(9)
    expect(event?.userMove).toBe(game.moves[8]?.san) // 0-indexed array, ply 9 = index 8
    expect(event?.userMove).toBe('Bd3')
    expect(event?.grade).toBe('blunder')
    expect(event?.fenBefore).toBe(game.moves[7]?.fenAfter) // fenBefore ply9 = fenAfter ply8
    // clockBefore is the MOVER's (White's) own clock before ply 9, i.e. White's own prior
    // move at ply 7 (0-indexed 6) -- NOT ply 8 (Black's move, the old buggy cross-side read).
    // Raw %clk for ply 7 (White's 4th move, Nf3): 0:09:43.1 = 583.1s.
    expect(event?.clockBefore).toBe(game.moves[6]?.clockSecs)
    expect(event?.clockBefore).toBeCloseTo(583.1, 5)
    expect(event?.timeSpent).toBe(game.moves[8]?.timeSpentSecs)
    expect(event?.phase).toBe('opening') // ply 9 is within the 20-ply opening window
  })

  it('produces no events for the opponent side when requesting a different username', () => {
    const parsed = parseGame(winNoIncrement as unknown as ChesscomGame)
    if ('reason' in parsed) throw new Error('expected successful parse')
    const game: Game = parsed
    const evals: MoveEval[] = [
      { gameId: game.id, ply: 9, pass: 'shallow', bestLine: [], depth: 8, cp: 0 },
      { gameId: game.id, ply: 10, pass: 'shallow', bestLine: [], depth: 8, cp: 900 },
    ]
    // Ply 9 is White's move; requesting Black's (1000EloMahtog) events should yield none.
    expect(extractErrorEvents(game, '1000EloMahtog', evals)).toHaveLength(0)
  })
})
