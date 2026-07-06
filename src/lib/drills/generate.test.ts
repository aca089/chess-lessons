import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from '../db/schema'
import { getDrillCards, putDrillCard, upsertGames, putMoveEvals } from '../db'
import type { GameRecord, MoveEval } from '../db/types'
import {
  MAX_USER_MOVES,
  MIN_WINP_GAP,
  generateDrills,
  generateDrillsForUser,
  type DrillSourceEvent,
} from './generate'

const USERNAME = 'alice'

function makeEvent(overrides: Partial<DrillSourceEvent> = {}): DrillSourceEvent {
  return {
    gameId: 'g1',
    ply: 10,
    fenBefore: '4k3/8/8/8/8/8/8/R2nK3 w - - 0 1', // Rxd1 wins a knight (+3 material)
    userMove: 'Kf1',
    bestLine: ['Rxd1'],
    drop: 35,
    grade: 'blunder',
    phase: 'middlegame',
    clockBefore: 300,
    timeSpent: 5,
    opponent: 'bob',
    playedAt: 1_700_000_000,
    ...overrides,
  }
}

function deepEval(gameId: string, ply: number, bestLine: string[] = []): MoveEval {
  return { gameId, ply, pass: 'deep', bestLine, depth: 18, cp: 300 }
}

function shallowEval(gameId: string, ply: number, bestLine: string[] = []): MoveEval {
  return { gameId, ply, pass: 'shallow', bestLine, depth: 8, cp: 300 }
}

describe('generateDrills', () => {
  it('accepts an event with deep-pass confirmation, a big winP gap, and a material-winning line', () => {
    const event = makeEvent()
    const result = generateDrills([event], [deepEval('g1', 10, ['Rxd1'])], USERNAME)

    expect(result.cards).toHaveLength(1)
    const card = result.cards[0]!
    expect(card.id).toBe('g1:10')
    expect(card.fen).toBe(event.fenBefore)
    expect(card.sideToMove).toBe('w')
    expect(card.solutionLine).toEqual(['Rxd1'])
    expect(card.userMove).toBe('Kf1')
    expect(card.gameId).toBe('g1')
    expect(card.playedAt).toBe(event.playedAt)
    expect(card.username).toBe(USERNAME)
    expect(card.srs).toEqual({ interval: 0, ease: 2.5, dueAt: expect.any(Number), reps: 0 })
    expect(Object.values(result.rejected).every((n) => n === 0)).toBe(true)
  })

  it('accepts a mating line even with zero material swing', () => {
    const event = makeEvent({
      gameId: 'g2',
      ply: 4,
      fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      bestLine: ['Qxf7#'],
      drop: 100,
    })
    const result = generateDrills([event], [deepEval('g2', 4, ['Qxf7#'])], USERNAME)
    expect(result.cards).toHaveLength(1)
  })

  it('rejects an event with no matching deep-pass eval', () => {
    const event = makeEvent()
    const result = generateDrills([event], [shallowEval('g1', 10, ['Rxd1'])], USERNAME)
    expect(result.cards).toHaveLength(0)
    expect(result.rejected['not-deep-pass']).toBe(1)
  })

  it('rejects an event with an empty best line', () => {
    const event = makeEvent({ bestLine: [] })
    const result = generateDrills([event], [deepEval('g1', 10, [])], USERNAME)
    expect(result.cards).toHaveLength(0)
    expect(result.rejected['no-best-line']).toBe(1)
  })

  it('rejects an event whose winP drop is below the gap threshold', () => {
    const event = makeEvent({ drop: MIN_WINP_GAP - 1 })
    const result = generateDrills([event], [deepEval('g1', 10, ['Rxd1'])], USERNAME)
    expect(result.cards).toHaveLength(0)
    expect(result.rejected['winp-gap-too-small']).toBe(1)
  })

  it('rejects a quiet positional line (no material swing, no mate, not a rescue)', () => {
    // King shuffles closer to a distant pawn — no capture, no check, no mate.
    const event = makeEvent({
      fenBefore: '4k3/8/8/8/8/8/8/4K3 w - - 0 1',
      bestLine: ['Kd2'],
    })
    const result = generateDrills([event], [deepEval('g1', 10, ['Kd2'])], USERNAME)
    expect(result.cards).toHaveLength(0)
    expect(result.rejected['not-plausibly-findable']).toBe(1)
  })

  it('rejects a line whose material swing is below the 2-point gate', () => {
    // Knight wins a lone pawn: +1 point, below the >=2 gate.
    const event = makeEvent({
      fenBefore: '4k3/8/8/8/3p4/8/2N5/4K3 w - - 0 1',
      bestLine: ['Nxd4'],
    })
    const result = generateDrills([event], [deepEval('g1', 10, ['Nxd4'])], USERNAME)
    expect(result.cards).toHaveLength(0)
    expect(result.rejected['not-plausibly-findable']).toBe(1)
  })

  it('rejects a solution line longer than MAX_USER_MOVES user moves', () => {
    // 7 plies = 4 user moves (ceil(7/2)), over the cap of 3.
    const event = makeEvent({ bestLine: ['Rxd1', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'] })
    const result = generateDrills([event], [deepEval('g1', 10, event.bestLine)], USERNAME)
    expect(result.cards).toHaveLength(0)
    expect(result.rejected['solution-too-long']).toBe(1)
  })

  it('accepts a solution line at exactly MAX_USER_MOVES user moves', () => {
    // 5 plies = 3 user moves (ceil(5/2)) — Rxd1 (wins knight, +3), then a forced shuffle.
    const event = makeEvent({
      fenBefore: '4k3/8/8/8/8/8/6r1/R2nK3 w - - 0 1',
      bestLine: ['Rxd1', 'Rg1', 'Kf2', 'Rg2+', 'Kf1'],
    })
    const result = generateDrills([event], [deepEval('g1', 10, event.bestLine)], USERNAME)
    expect(result.cards).toHaveLength(1)
  })

  it('dedupes by (gameId, ply): regenerating from the same events is idempotent', () => {
    const event = makeEvent()
    const evals = [deepEval('g1', 10, ['Rxd1'])]
    const first = generateDrills([event], evals, USERNAME, 1000)
    const second = generateDrills([event, event], evals, USERNAME, 2000)

    expect(first.cards).toHaveLength(1)
    expect(second.cards).toHaveLength(1)
    expect(second.cards[0]!.id).toBe(first.cards[0]!.id)
  })

  it('keeps rejection counts independent across multiple events', () => {
    const events = [
      makeEvent({ gameId: 'g1', ply: 10 }), // accepted
      makeEvent({ gameId: 'g1', ply: 12, bestLine: [] }), // no-best-line
      makeEvent({ gameId: 'g1', ply: 14, drop: 5 }), // winp-gap-too-small
    ]
    const evals = [
      deepEval('g1', 10, ['Rxd1']),
      deepEval('g1', 12, []),
      deepEval('g1', 14, ['Rxd1']),
    ]
    const result = generateDrills(events, evals, USERNAME)
    expect(result.cards).toHaveLength(1)
    expect(result.rejected['no-best-line']).toBe(1)
    expect(result.rejected['winp-gap-too-small']).toBe(1)
  })

  it('caps user moves at MAX_USER_MOVES (sanity on the exported constant)', () => {
    expect(MAX_USER_MOVES).toBe(3)
  })
})

describe('generateDrillsForUser', () => {
  // Ply 1 (white, arbitrary quiet move) sets up ply 2's fenBefore as a hand-verified position
  // where black (USERNAME) to move has Nxd1 available, winning white's undefended queen
  // outright — but instead plays the quiet Kf8, missing it (a real T023-style hanging-piece
  // event). `wire.ts` reconstructs `fenBefore` purely from the previous move's `fenAfter`
  // (never re-validates a move list's own internal legality), so ply 1's `san`/`fenAfter` only
  // need to be *a* legal move from the start position — the exact san string is cosmetic.
  const FEN_BEFORE_BLUNDER = '4k3/8/8/8/8/8/1n6/3QK3 b - - 0 1'
  const FEN_AFTER_BLUNDER = '5k2/8/8/8/8/8/1n6/3QK3 w - - 1 2'
  const MOVES: GameRecord['moves'] = [
    { san: 'e4', fenAfter: FEN_BEFORE_BLUNDER, clockSecs: 595 },
    { san: 'Kf8', fenAfter: FEN_AFTER_BLUNDER, clockSecs: 585 },
  ]

  let db: ChessLeakDatabase

  beforeEach(async () => {
    db = createDatabase(`test-drills-generate-${Math.random()}`)
    await db.open()
  })

  function makeGame(id: string): GameRecord {
    return {
      id,
      url: `https://chess.com/game/${id}`,
      timeClass: 'rapid',
      timeControl: '600',
      rated: true,
      eco: 'C20',
      endTime: 1_700_000_000,
      white: { username: 'bob', rating: 1180, result: 'win' },
      black: { username: USERNAME, rating: 1200, result: 'checkmated' },
      termination: 'bob won by checkmate',
      moves: MOVES,
    }
  }

  it('loads persisted games+evals, generates cards, and persists them idempotently', async () => {
    await upsertGames(db, [makeGame('g1')])
    const evals: MoveEval[] = [
      { gameId: 'g1', ply: 1, pass: 'deep', cp: 0, bestLine: [], depth: 18 },
      // Ply 2's eval (position before black's Kf8 blunder) carries the missed best move
      // (Nxd1, winning the queen) per events.ts's `bestLine: beforeEval.bestLine`.
      { gameId: 'g1', ply: 2, pass: 'deep', cp: 0, bestLine: ['Nxd1'], depth: 18 },
      // Ply 3's eval (after Kf8, white to move) crashes for black, producing the drop.
      { gameId: 'g1', ply: 3, pass: 'deep', cp: 900, bestLine: [], depth: 18 },
    ]
    await putMoveEvals(db, evals)

    const result = await generateDrillsForUser(db, USERNAME, 12345)
    expect(result.cards).toHaveLength(1)
    const card = result.cards[0]!
    expect(card.id).toBe('g1:2')
    expect(card.fen).toBe(FEN_BEFORE_BLUNDER)
    expect(card.sideToMove).toBe('b')
    expect(card.solutionLine).toEqual(['Nxd1'])
    expect(card.userMove).toBe('Kf8')
    expect(card.gameId).toBe('g1')
    expect(card.playedAt).toBe(1_700_000_000)
    expect(card.srs.dueAt).toBe(12345)

    const persisted = await getDrillCards(db, USERNAME)
    expect(persisted).toHaveLength(1)
    expect(persisted[0]!.id).toBe('g1:2')

    // Regenerating (idempotent per the task's AC) must not duplicate the card.
    const second = await generateDrillsForUser(db, USERNAME, 99999)
    expect(second.cards).toHaveLength(1)
    const persistedAgain = await getDrillCards(db, USERNAME)
    expect(persistedAgain).toHaveLength(1)
  })

  it('preserves an existing card\'s srs state on regeneration instead of resetting it', async () => {
    await upsertGames(db, [makeGame('g1')])
    const evals: MoveEval[] = [
      { gameId: 'g1', ply: 1, pass: 'deep', cp: 0, bestLine: [], depth: 18 },
      { gameId: 'g1', ply: 2, pass: 'deep', cp: 0, bestLine: ['Nxd1'], depth: 18 },
      { gameId: 'g1', ply: 3, pass: 'deep', cp: 900, bestLine: [], depth: 18 },
    ]
    await putMoveEvals(db, evals)

    const first = await generateDrillsForUser(db, USERNAME, 12345)
    expect(first.cards).toHaveLength(1)

    // Simulate the user having reviewed the card: bump its srs state well
    // past the freshly-generated default, as putDrillCard (T016's session
    // finish path) would after a real review.
    const reviewed = { ...first.cards[0]!, srs: { interval: 14, ease: 2.8, dueAt: 5_000_000, reps: 3 } }
    await putDrillCard(db, reviewed)

    // Regenerate (e.g. a poll tick or a revisit) — must not rewind srs.
    const second = await generateDrillsForUser(db, USERNAME, 99999)
    expect(second.cards).toHaveLength(1)
    expect(second.cards[0]!.srs).toEqual(reviewed.srs)

    const persisted = await getDrillCards(db, USERNAME)
    expect(persisted).toHaveLength(1)
    expect(persisted[0]!.srs).toEqual(reviewed.srs)
  })
})

describe('generateDrills: underpromotion rejection', () => {
  it('rejects a solution line whose key move is an underpromotion (auto-queen UI cannot enter it)', () => {
    // A pawn promotion where underpromoting to a knight is strictly better
    // (e.g. avoiding stalemate/skewer) than queening — engine bestLine would
    // read '...=N' rather than '...=Q'.
    const event = makeEvent({
      fenBefore: '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1',
      bestLine: ['b8=N+'],
      drop: 100,
    })
    const result = generateDrills([event], [deepEval('g1', 10, ['b8=N+'])], USERNAME)
    expect(result.cards).toHaveLength(0)
    expect(result.rejected.underpromotion).toBe(1)
  })

  it('accepts a solution line that promotes to a queen', () => {
    const event = makeEvent({
      fenBefore: '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1',
      bestLine: ['b8=Q+'],
      drop: 100,
    })
    const result = generateDrills([event], [deepEval('g1', 10, ['b8=Q+'])], USERNAME)
    expect(result.cards).toHaveLength(1)
  })
})
