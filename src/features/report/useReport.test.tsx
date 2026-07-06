// End-to-end proof of T030's wiring AC: after a user's games are analyzed
// (persisted games + deep-pass evals + 'done' analysisState), rendering the
// report screen's hook must leave drill cards in the DB for `getDrillCards`
// to find — the seam the drills screen otherwise has nothing to read from
// (see tasks/T030-drill-generation-wiring.md).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { createDatabase, type ChessLeakDatabase } from '../../lib/db/schema'
import { getDrillCards, putDrillCard, putMoveEvals, setAnalysisStatus, upsertGames, upsertProfile } from '../../lib/db'
import type { GameRecord, MoveEval } from '../../lib/db/types'
import { useReport, REPORT_MIN_ANALYZED_GAMES } from './useReport'

const USERNAME = 'alice'

// Same hand-verified hanging-piece-blunder fixture generate.test.ts uses:
// black (USERNAME) misses Nxd1 (wins white's undefended queen) and instead
// plays the quiet Kf8, which crashes black's eval — a real drill-suitable event.
const FEN_BEFORE_BLUNDER = '4k3/8/8/8/8/8/1n6/3QK3 b - - 0 1'
const FEN_AFTER_BLUNDER = '5k2/8/8/8/8/8/1n6/3QK3 w - - 1 2'
const BLUNDER_MOVES: GameRecord['moves'] = [
  { san: 'e4', fenAfter: FEN_BEFORE_BLUNDER, clockSecs: 595 },
  { san: 'Kf8', fenAfter: FEN_AFTER_BLUNDER, clockSecs: 585 },
]

function makeBlunderGame(id: string, endTime: number): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'C20',
    endTime,
    white: { username: 'bob', rating: 1180, result: 'win' },
    black: { username: USERNAME, rating: 1200, result: 'checkmated' },
    termination: 'bob won by checkmate',
    moves: BLUNDER_MOVES,
  }
}

function makeFillerGame(id: string, endTime: number): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    endTime,
    white: { username: USERNAME, rating: 1200, result: 'win' },
    black: { username: 'carol', rating: 1180, result: 'checkmated' },
    moves: [],
  }
}

const BLUNDER_EVALS: MoveEval[] = [
  { gameId: 'blunder', ply: 1, pass: 'deep', cp: 0, bestLine: [], depth: 18 },
  { gameId: 'blunder', ply: 2, pass: 'deep', cp: 0, bestLine: ['Nxd1'], depth: 18 },
  { gameId: 'blunder', ply: 3, pass: 'deep', cp: 900, bestLine: [], depth: 18 },
]

function Harness({ db, username }: { db: ChessLeakDatabase; username: string }) {
  useReport(db, username)
  return null
}

let db: ChessLeakDatabase

beforeEach(async () => {
  db = createDatabase(`test-usereport-drills-${Math.random()}`)
  await db.open()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network disabled in this test file')))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('useReport: drill generation wiring (T030)', () => {
  it('generates drill cards once enough games are analyzed, visible via getDrillCards', async () => {
    await upsertProfile(db, { username: USERNAME, rating: 1200 })

    const games: GameRecord[] = [makeBlunderGame('blunder', 1_700_000_000)]
    for (let i = 0; i < REPORT_MIN_ANALYZED_GAMES - 1; i++) {
      games.push(makeFillerGame(`filler${i}`, 1_700_000_100 + i * 60))
    }
    await upsertGames(db, games)
    await putMoveEvals(db, BLUNDER_EVALS)
    for (const game of games) {
      await setAnalysisStatus(db, game.id, 'done')
    }

    render(<Harness db={db} username={USERNAME} />)

    await waitFor(async () => {
      const cards = await getDrillCards(db, USERNAME)
      expect(cards).toHaveLength(1)
    })

    const cards = await getDrillCards(db, USERNAME)
    expect(cards[0]!.id).toBe('blunder:2')
    expect(cards[0]!.fen).toBe(FEN_BEFORE_BLUNDER)
  })

  it('does not reset an existing card\'s srs state on a repeat render/poll', async () => {
    await upsertProfile(db, { username: USERNAME, rating: 1200 })

    const games: GameRecord[] = [makeBlunderGame('blunder', 1_700_000_000)]
    for (let i = 0; i < REPORT_MIN_ANALYZED_GAMES - 1; i++) {
      games.push(makeFillerGame(`filler${i}`, 1_700_000_100 + i * 60))
    }
    await upsertGames(db, games)
    await putMoveEvals(db, BLUNDER_EVALS)
    for (const game of games) {
      await setAnalysisStatus(db, game.id, 'done')
    }

    const { unmount } = render(<Harness db={db} username={USERNAME} />)
    await waitFor(async () => {
      const cards = await getDrillCards(db, USERNAME)
      expect(cards).toHaveLength(1)
    })
    unmount()

    const [firstCard] = await getDrillCards(db, USERNAME)
    const reviewed = { ...firstCard!, srs: { interval: 21, ease: 2.9, dueAt: 9_999_999, reps: 4 } }
    await putDrillCard(db, reviewed)

    // Re-render (simulating a poll tick / revisit) — must not clobber srs.
    render(<Harness db={db} username={USERNAME} />)
    await waitFor(async () => {
      const cards = await getDrillCards(db, USERNAME)
      expect(cards[0]!.srs).toEqual(reviewed.srs)
    })
  })
})
