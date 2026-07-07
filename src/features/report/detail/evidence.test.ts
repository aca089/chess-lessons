import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from '../../../lib/db/schema'
import { upsertGames, putMoveEvals } from '../../../lib/db'
import type { GameRecord, MoveEval } from '../../../lib/db/types'
import type { Leak } from '../../../lib/diagnosis/rank'
import { isGameLevelLeakType, loadEvidenceForLeak, moveSquares, playerColor } from './evidence'

const USERNAME = 'Alice'

/** A short, real, legal opening: 4 plies. */
const FENS = [
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
  'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
  'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/3B1N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
]
function makeGame(id: string, endTime: number): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'C50',
    endTime,
    white: { username: USERNAME, rating: 1200, result: 'win' },
    black: { username: 'Bob', rating: 1180, result: 'checkmated' },
    moves: [
      { san: 'e4', fenAfter: FENS[0] as string },
      { san: 'e5', fenAfter: FENS[1] as string },
      { san: 'Nf3', fenAfter: FENS[2] as string },
      { san: 'Nc6', fenAfter: FENS[3] as string },
    ],
  }
}

function makeLeak(overrides: Partial<Leak> = {}): Leak {
  return {
    leakType: 'fast-move-blunders',
    events: [],
    gamesAffected: 1,
    eloCost: 10,
    weightedEloCost: 10,
    confidence: 0.9,
    confidenceTier: 'high',
    earliestEndTime: 1000,
    latestEndTime: 2000,
    meetsMinSample: true,
    sampleSize: 5,
    meetsReportingFloor: true,
    earlySignal: false,
    sampleUnit: 'events',
    ...overrides,
  }
}

let db: ChessLeakDatabase

beforeEach(async () => {
  db = createDatabase(`test-evidence-${Math.random()}`)
  await db.open()
})

describe('isGameLevelLeakType', () => {
  it('flags leaks 5-8 as game-level', () => {
    expect(isGameLevelLeakType('conversion-failure')).toBe(true)
    expect(isGameLevelLeakType('opening-leak:C50')).toBe(true)
    expect(isGameLevelLeakType('endgame-leak:R-ending')).toBe(true)
    expect(isGameLevelLeakType('tilt')).toBe(true)
  })

  it('does not flag move-level leaks 1-4', () => {
    expect(isGameLevelLeakType('fast-move-blunders')).toBe(false)
    expect(isGameLevelLeakType('time-pressure-errors')).toBe(false)
    expect(isGameLevelLeakType('hanging-pieces')).toBe(false)
    expect(isGameLevelLeakType('missed-tactics:fork')).toBe(false)
  })
})

describe('loadEvidenceForLeak', () => {
  it('builds move evidence rows with fenBefore, userMove, bestMove, and winP drop', async () => {
    await upsertGames(db, [makeGame('g1', 2_000_000)])
    const evals: MoveEval[] = [
      // Ply 3 = white's 2nd move (Nf3 was played; suppose best was something else).
      { gameId: 'g1', ply: 3, pass: 'deep', cp: 50, bestLine: ['Bc4'], depth: 16 },
      { gameId: 'g1', ply: 4, pass: 'deep', cp: 400, bestLine: [], depth: 16 },
    ]
    await putMoveEvals(db, evals)

    const leak = makeLeak({ events: [{ gameId: 'g1', ply: 3 }] })
    const rows = await loadEvidenceForLeak(db, USERNAME, leak)

    expect(rows).toHaveLength(1)
    const row = rows[0]
    expect(row?.kind).toBe('move')
    if (row?.kind !== 'move') throw new Error('expected move evidence')
    expect(row.userMove).toBe('Nf3')
    expect(row.bestMove).toBe('Bc4')
    expect(row.fenBefore).toBe(FENS[1])
    expect(row.opponent).toBe('Bob')
    expect(row.gameUrl).toBe('https://chess.com/game/g1')
    expect(row.playerColor).toBe('w')
    // winP drop should be positive: eval went from +50cp to -400 (from the mover's perspective).
    expect(row.winPDrop).toBeGreaterThan(0)
  })

  it('builds one game-summary row per distinct game for game-level leaks', async () => {
    await upsertGames(db, [makeGame('g1', 2_000_000), makeGame('g2', 3_000_000)])

    const leak = makeLeak({
      leakType: 'conversion-failure',
      events: [
        { gameId: 'g1', ply: 0 },
        { gameId: 'g2', ply: 0 },
      ],
    })
    const rows = await loadEvidenceForLeak(db, USERNAME, leak)

    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.kind === 'game')).toBe(true)
    // Newest first.
    expect(rows[0]?.gameId).toBe('g2')
    expect(rows[1]?.gameId).toBe('g1')
  })

  it('sorts move-level evidence newest-first', async () => {
    await upsertGames(db, [makeGame('older', 1_000_000), makeGame('newer', 5_000_000)])
    await putMoveEvals(db, [
      { gameId: 'older', ply: 1, pass: 'shallow', cp: 20, bestLine: [], depth: 8 },
      { gameId: 'older', ply: 2, pass: 'shallow', cp: 20, bestLine: [], depth: 8 },
      { gameId: 'newer', ply: 1, pass: 'shallow', cp: 20, bestLine: [], depth: 8 },
      { gameId: 'newer', ply: 2, pass: 'shallow', cp: 20, bestLine: [], depth: 8 },
    ])
    const leak = makeLeak({
      events: [
        { gameId: 'older', ply: 1 },
        { gameId: 'newer', ply: 1 },
      ],
    })
    const rows = await loadEvidenceForLeak(db, USERNAME, leak)
    expect(rows.map((r) => r.gameId)).toEqual(['newer', 'older'])
  })

  it('skips events whose game record is missing rather than throwing', async () => {
    const leak = makeLeak({ events: [{ gameId: 'missing', ply: 1 }] })
    const rows = await loadEvidenceForLeak(db, USERNAME, leak)
    expect(rows).toEqual([])
  })
})

describe('moveSquares', () => {
  it('resolves from/to squares for a legal SAN move', () => {
    expect(moveSquares(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      'e4',
    )).toEqual({ from: 'e2', to: 'e4' })
  })

  it('returns undefined for an illegal move rather than throwing', () => {
    expect(moveSquares(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      'Qh5',
    )).toBeUndefined()
  })
})

describe('playerColor', () => {
  it('returns w when the username matches the white player', () => {
    expect(playerColor(makeGame('g1', 0), USERNAME)).toBe('w')
  })

  it('returns b when the username matches the black player', () => {
    expect(playerColor(makeGame('g1', 0), 'Bob')).toBe('b')
  })
})
