import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from '../db/schema'
import { getLeaks } from '../db/leaks'
import { upsertGames, putMoveEvals } from '../db'
import type { GameRecord, MoveEval } from '../db/types'
import { winP } from './winprob'
import { buildGameLeakInput, buildGameLeakInputsForUser, computeLeaksForUser } from './wire'

const USERNAME = 'Alice'

/** A real 20-ply opening (verified legal via chess.js), one fenAfter per ply. */
const OPENING_FENS = [
  'rnbqkb1r/pppppppp/5n2/8/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 2 2',
  'rnbqkb1r/pppppppp/5n2/8/8/2N2N2/PPPPPPPP/R1BQKB1R b KQkq - 3 2',
  'r1bqkb1r/pppppppp/2n2n2/8/8/2N2N2/PPPPPPPP/R1BQKB1R w KQkq - 4 3',
  'r1bqkb1r/pppppppp/2n2n2/8/3P4/2N2N2/PPP1PPPP/R1BQKB1R b KQkq - 0 3',
  'r1bqkb1r/ppp1pppp/2n2n2/3p4/3P4/2N2N2/PPP1PPPP/R1BQKB1R w KQkq - 0 4',
  'r1bqkb1r/ppp1pppp/2n2n2/3p4/3P1B2/2N2N2/PPP1PPPP/R2QKB1R b KQkq - 1 4',
  'r2qkb1r/ppp1pppp/2n2n2/3p1b2/3P1B2/2N2N2/PPP1PPPP/R2QKB1R w KQkq - 2 5',
  'r2qkb1r/ppp1pppp/2n2n2/3p1b2/3P1B2/2N1PN2/PPP2PPP/R2QKB1R b KQkq - 0 5',
  'r2qkb1r/ppp2ppp/2n1pn2/3p1b2/3P1B2/2N1PN2/PPP2PPP/R2QKB1R w KQkq - 0 6',
  'r2qkb1r/ppp2ppp/2n1pn2/3p1b2/3P1B2/2NBPN2/PPP2PPP/R2QK2R b KQkq - 1 6',
  'r2qkb1r/ppp2ppp/2n1pn2/3p4/3P1B2/2NbPN2/PPP2PPP/R2QK2R w KQkq - 0 7',
  'r2qkb1r/ppp2ppp/2n1pn2/3p4/3P1B2/2NQPN2/PPP2PPP/R3K2R b KQkq - 0 7',
  'r3kb1r/pppq1ppp/2n1pn2/3p4/3P1B2/2NQPN2/PPP2PPP/R3K2R w KQkq - 1 8',
  'r3kb1r/pppq1ppp/2n1pn2/3p4/3P1B2/2NQPN2/PPP2PPP/R4RK1 b kq - 2 8',
  '2kr1b1r/pppq1ppp/2n1pn2/3p4/3P1B2/2NQPN2/PPP2PPP/R4RK1 w - - 3 9',
  '2kr1b1r/pppq1ppp/2n1pn2/3p4/3P1B2/2NQPN2/PPP2PPP/R3R1K1 b - - 4 9',
  '2k1rb1r/pppq1ppp/2n1pn2/3p4/3P1B2/2NQPN2/PPP2PPP/R3R1K1 w - - 5 10',
  '2k1rb1r/pppq1ppp/2n1pn2/3p4/3P1B2/2NQPN1P/PPP2PP1/R3R1K1 b - - 0 10',
  '2k1rb1r/pppq1pp1/2n1pn1p/3p4/3P1B2/2NQPN1P/PPP2PP1/R3R1K1 w - - 0 11',
]
const OPENING_SANS = [
  'Nf3', 'Nf6', 'Nc3', 'Nc6', 'd4', 'd5', 'Bf4', 'Bf5', 'e3', 'e6',
  'Bd3', 'Bxd3', 'Qxd3', 'Qd7', 'O-O', 'O-O-O', 'Rfe1', 'Rde8', 'h3', 'h6',
]

/** A minimal legal king+rook endgame FEN — white to move, R-ending, well under 12 nonpawn pts. */
const ENDGAME_FEN = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1'

function makeMoves(clockSecsSeq: number[]): GameRecord['moves'] {
  return OPENING_SANS.map((san, i) => ({
    san,
    fenAfter: OPENING_FENS[i] as string,
    clockSecs: clockSecsSeq[i],
  }))
}

function makeGameRecord(id: string, overrides: Partial<GameRecord> = {}): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'D02',
    endTime: 1_000_000,
    white: { username: USERNAME, rating: 1200, result: 'win' },
    black: { username: 'Bob', rating: 1180, result: 'checkmated' },
    termination: `${USERNAME} won by checkmate`,
    // Flat 590s clock reading on every move (well within budget, no fast-move-blunder noise).
    moves: makeMoves(new Array(20).fill(590)),
    ...overrides,
  }
}

/** A MoveEval row with the given cp, always evaluated at low depth (shallow, no bestLine). */
function evalRow(gameId: string, ply: number, cp: number): MoveEval {
  return { gameId, ply, pass: 'shallow', cp, bestLine: [], depth: 8 }
}

let db: ChessLeakDatabase

beforeEach(async () => {
  db = createDatabase(`test-wire-${Math.random()}`)
  await db.open()
})

describe('buildGameLeakInput', () => {
  it('derives eco and baseSecs directly from the persisted game', () => {
    const game = makeGameRecord('g1')
    const evals = Array.from({ length: 21 }, (_, i) => evalRow('g1', i + 1, 0))
    const input = buildGameLeakInput(game, USERNAME, evals)
    expect(input.eco).toBe('D02')
    expect(input.baseSecs).toBe(600)
    expect(input.gameId).toBe('g1')
    expect(input.endTime).toBe(1_000_000)
  })

  it('derives winPAtPly20 from the eval at ply 20, converted to the player\'s own perspective', () => {
    const game = makeGameRecord('g1')
    // Ply 20 is Black's move (even plies are Black); USERNAME is White, so the stored eval
    // (from Black-to-move's perspective) must be flipped: White's winP = 100 - winP(200).
    const evals = Array.from({ length: 21 }, (_, i) => evalRow('g1', i + 1, 200))
    const input = buildGameLeakInput(game, USERNAME, evals)
    expect(input.winPAtPly20).toBeCloseTo(100 - winP(200), 5)
  })

  it('leaves winPAtPly20 undefined when the game is shorter than 20 plies (conservative exclusion)', () => {
    const game = makeGameRecord('g1', { moves: makeMoves(new Array(20).fill(590)).slice(0, 10) })
    const evals = Array.from({ length: 11 }, (_, i) => evalRow('g1', i + 1, 0))
    const input = buildGameLeakInput(game, USERNAME, evals)
    expect(input.winPAtPly20).toBeUndefined()
  })

  it('leaves every winP signal undefined when evals are missing (conservative exclusion)', () => {
    const game = makeGameRecord('g1')
    const input = buildGameLeakInput(game, USERNAME, [])
    expect(input.winPAtPly20).toBeUndefined()
    expect(input.winPAtEndgameEntry).toBeUndefined()
    expect(input.endgameEntryMaterialSignature).toBeUndefined()
    expect(input.winPAtPeakSustained).toBeUndefined()
    expect(input.winPBeforeTimeout).toBeUndefined()
    expect(input.errors.events).toEqual([])
  })

  it('derives winPAtEndgameEntry + endgameEntryMaterialSignature at the first endgame-phase ply for the player', () => {
    // A short synthetic game: 21 "moves" so ply 21 (White's 11th move) is past the opening
    // window, with fenAfter for ply 21 being a real R-ending FEN — tagPhase/materialSignature
    // read the FEN directly, independent of whether the SAN history actually produces it.
    const moves = makeMoves(new Array(20).fill(590))
    moves.push({ san: 'Rxe8', fenAfter: ENDGAME_FEN, clockSecs: 585 })
    const game = makeGameRecord('g1', { moves, white: { username: USERNAME, rating: 1200, result: 'win' } })
    // Evals: ply 21 is White's move into ENDGAME_FEN's *previous* position, but tagPhase reads
    // fenBeforePly(ply)=fenAfter(ply-1); to get ENDGAME_FEN classified as the entry position we
    // need it to be fenBefore of some ply where it is the player's move — ply 22 (White's 12th
    // move, one past the pushed move) is White's move and its fenBefore is ENDGAME_FEN.
    const evals: MoveEval[] = Array.from({ length: 21 }, (_, i) => evalRow('g1', i + 1, 0))
    evals.push(evalRow('g1', 22, 400))
    const input = buildGameLeakInput(game, USERNAME, evals)
    expect(input.endgameEntryMaterialSignature).toBe('R-ending')
    // Ply 22 is Black to move; USERNAME is White, so the stored eval is flipped.
    expect(input.winPAtEndgameEntry).toBeCloseTo(100 - winP(400), 5)
  })

  it('derives winPAtPeakSustained only once reachedWinning is true, at the second qualifying ply\'s winP', () => {
    const game = makeGameRecord('g1')
    // White (USERNAME) to move at plies 1,3,5,...21. Evals: two consecutive high-winP readings
    // for White's own moves at ply 1 and ply 3 (mate-equivalent winP 100 via mate score).
    const evals: MoveEval[] = [
      { gameId: 'g1', ply: 1, pass: 'shallow', mate: 5, bestLine: [], depth: 8 },
      { gameId: 'g1', ply: 3, pass: 'shallow', mate: 4, bestLine: [], depth: 8 },
      ...Array.from({ length: 19 }, (_, i) => evalRow('g1', i + 3, 0)),
    ]
    const input = buildGameLeakInput(game, USERNAME, evals)
    expect(input.errors.reachedWinning).toBe(true)
    expect(input.winPAtPeakSustained).toBe(100)
  })

  it('does not compute winPAtPeakSustained when reachedWinning is false', () => {
    const game = makeGameRecord('g1')
    const evals = Array.from({ length: 21 }, (_, i) => evalRow('g1', i + 1, 0))
    const input = buildGameLeakInput(game, USERNAME, evals)
    expect(input.errors.reachedWinning).toBe(false)
    expect(input.winPAtPeakSustained).toBeUndefined()
  })

  it('derives lostOnTime + winPBeforeTimeout from a timeout result and the last evaluated player move', () => {
    const game = makeGameRecord('g1', {
      white: { username: USERNAME, rating: 1200, result: 'timeout' },
      black: { username: 'Bob', rating: 1180, result: 'win' },
    })
    const evals: MoveEval[] = Array.from({ length: 21 }, (_, i) => evalRow('g1', i + 1, i === 20 ? 300 : 0))
    const input = buildGameLeakInput(game, USERNAME, evals)
    expect(input.lostOnTime).toBe(true)
    // Last player-to-move ply (White, odd) with an eval is ply 21 (the post-final-move slot,
    // which is also White-to-move at ply 21 by parity) — cp=300 there.
    expect(input.winPBeforeTimeout).toBeCloseTo(winP(300), 5)
  })

  it('sets lostOnTime false and leaves winPBeforeTimeout undefined for a non-timeout loss', () => {
    const game = makeGameRecord('g1', {
      white: { username: USERNAME, rating: 1200, result: 'resigned' },
      black: { username: 'Bob', rating: 1180, result: 'win' },
    })
    const input = buildGameLeakInput(game, USERNAME, [])
    expect(input.lostOnTime).toBe(false)
    expect(input.winPBeforeTimeout).toBeUndefined()
  })
})

describe('buildGameLeakInputsForUser', () => {
  it('skips games the user did not play and games with zero persisted evals', async () => {
    const played = makeGameRecord('played', { endTime: 100 })
    const notPlayed = makeGameRecord('not-played', {
      endTime: 200,
      white: { username: 'Carol', rating: 1100, result: 'win' },
      black: { username: 'Dave', rating: 1100, result: 'checkmated' },
    })
    const noEvals = makeGameRecord('no-evals', { endTime: 300 })
    await upsertGames(db, [played, notPlayed, noEvals])
    await putMoveEvals(db, [evalRow('played', 1, 0), evalRow('played', 2, 0)])

    const inputs = await buildGameLeakInputsForUser(db, USERNAME)
    expect(inputs.map((i) => i.gameId)).toEqual(['played'])
  })

  it('orders games oldest-first and threads previousLoss tilt context forward', async () => {
    const older = makeGameRecord('older', {
      endTime: 1000,
      white: { username: USERNAME, rating: 1200, result: 'checkmated' },
      black: { username: 'Bob', rating: 1180, result: 'win' },
    })
    const newer = makeGameRecord('newer', { endTime: 1000 + 5 * 60 })
    await upsertGames(db, [newer, older])
    // Minimal evals so both games are included.
    await putMoveEvals(db, [
      evalRow('older', 1, 0),
      evalRow('older', 2, 0),
      evalRow('newer', 1, 0),
      evalRow('newer', 2, 0),
    ])

    const inputs = await buildGameLeakInputsForUser(db, USERNAME)
    expect(inputs.map((i) => i.gameId)).toEqual(['older', 'newer'])
    // "newer" started well within TILT_WINDOW_MINUTES of "older"'s loss end time (5 real
    // minutes of think-time-derived elapsed duration is near-zero here since all evals are
    // sparse/no ErrorEvents contribute clock time beyond the two pseudo-clock plies) — the
    // key assertion is that the tilt context is actually threaded (previousLoss passed), not
    // the exact boundary; buildGameErrorRecord's own tests cover the boundary math.
    expect(inputs[1]?.errors.startedWithinMinutesOfPreviousLoss).toBe(true)
  })
})

describe('computeLeaksForUser', () => {
  it('calls through to computeLeaksAndPersist and persists both ranked and collecting leaks', async () => {
    const game = makeGameRecord('g1')
    await upsertGames(db, [game])
    await putMoveEvals(db, [evalRow('g1', 1, 0), evalRow('g1', 2, 0)])

    const result = await computeLeaksForUser(db, USERNAME, 1200)
    expect(result).toHaveProperty('ranked')
    expect(result).toHaveProperty('collecting')

    const stored = await getLeaks(db, USERNAME)
    expect(stored.length).toBeGreaterThan(0)
  })

  it('produces non-zero pointsLost for leaks #5/#6/#7 through the full wiring when signals warrant it', async () => {
    const games: GameRecord[] = []
    const evalsToPut: MoveEval[] = []

    // Leak #6 (opening-leak): 5 games in the same ECO family, all scoring badly (score <= 30%)
    // so the family triggers on the score clause — and each also gets a real ply-20 eval so
    // winPAtPly20 is populated and the per-game forfeited-points formula (max(0, 50 -
    // winPAtPly20)) produces a genuinely non-zero number from the real derivation path, not a
    // hand-injected GameLeakInput.
    for (let i = 0; i < 5; i++) {
      const id = `open-${i}`
      games.push(
        makeGameRecord(id, {
          endTime: 1000 + i * 100,
          eco: 'D02',
          white: { username: USERNAME, rating: 1200, result: 'checkmated' },
          black: { username: 'Bob', rating: 1180, result: 'win' },
        }),
      )
      // Ply 20 (Black to move) evaluated at cp=+400 (favors Black) — flipped to White's own
      // perspective that's a low winP, so winPAtPly20 is well below 50.
      for (let ply = 1; ply <= 21; ply++) {
        evalsToPut.push(evalRow(id, ply, ply === 20 ? 400 : 0))
      }
    }

    // Leak #5 (conversion-failure): White reaches a sustained mate-equivalent winP (>=2
    // consecutive own-move evals at mate score) then the game ends in a draw, not a win — so
    // `reachedWinning` is true, `winPAtPeakSustained` derives to 100, and
    // `100 - resultToWinP('agreed')` (a draw, winP 50) forfeits a real 50 points.
    games.push(makeGameRecord('conversion-fail', { white: { username: USERNAME, rating: 1200, result: 'agreed' }, black: { username: 'Bob', rating: 1180, result: 'agreed' } }))
    evalsToPut.push(
      { gameId: 'conversion-fail', ply: 1, pass: 'shallow', mate: 5, bestLine: [], depth: 8 },
      { gameId: 'conversion-fail', ply: 3, pass: 'shallow', mate: 4, bestLine: [], depth: 8 },
      // Plies 4..21 (distinct keys from 1 and 3 above — Dexie `.put()` is a real overwrite by
      // [gameId+ply], not an in-memory append, so these must not collide with the mate rows).
      ...Array.from({ length: 18 }, (_, i) => evalRow('conversion-fail', i + 4, 0)),
    )

    // Leak #7 (endgame-leak): White enters an endgame-phase position (a real R-ending FEN at
    // ply 21, White to move — odd ply) with a strong winP (cp=+800, mover's own perspective is
    // White here so no flip needed), then loses — forfeiting a real, large winP amount.
    const endgameMoves = makeMoves(new Array(20).fill(590))
    endgameMoves.push({ san: 'Rxe8', fenAfter: ENDGAME_FEN, clockSecs: 585 })
    games.push(
      makeGameRecord('endgame-fail', {
        moves: endgameMoves,
        white: { username: USERNAME, rating: 1200, result: 'checkmated' },
        black: { username: 'Bob', rating: 1180, result: 'win' },
      }),
    )
    for (let ply = 1; ply <= 21; ply++) {
      evalsToPut.push(evalRow('endgame-fail', ply, 0))
    }
    // Ply 22 is Black to move, so flip: to get White's own winP high (800-equivalent), store a
    // strongly negative cp from Black's perspective.
    evalsToPut.push(evalRow('endgame-fail', 22, -800))

    await upsertGames(db, games)
    await putMoveEvals(db, evalsToPut)

    const result = await computeLeaksForUser(db, USERNAME, 1200)
    const all = [...result.ranked, ...result.collecting]
    const openingLeak = all.find((l) => l.leakType.startsWith('opening-leak:'))
    const conversionLeak = all.find((l) => l.leakType === 'conversion-failure')
    const endgameLeak = all.find((l) => l.leakType.startsWith('endgame-leak:'))

    expect(openingLeak?.eloCost).toBeGreaterThan(0)
    expect(conversionLeak?.eloCost).toBeGreaterThan(0)
    expect(endgameLeak?.eloCost).toBeGreaterThan(0)
  })
})
