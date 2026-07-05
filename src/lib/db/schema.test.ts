import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from './schema'
import {
  clearDerived,
  getActiveUsername,
  getAllGameIds,
  getAllProfiles,
  getAnalysisState,
  getDrillCards,
  getDueDrillCards,
  getGame,
  getGameIdsByStatus,
  getLeaks,
  getMoveEval,
  getMoveEvalsForGame,
  getProfile,
  putDrillCard,
  putLeaks,
  putMoveEval,
  setActiveUsername,
  setAnalysisStatus,
  upsertGames,
  upsertProfile,
} from './index'
import type { DrillCard, GameRecord, MoveEval } from './types'

function makeGame(id: string, overrides: Partial<GameRecord> = {}): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'B01',
    endTime: 1000,
    white: { username: 'alice', rating: 1200, result: 'win' },
    black: { username: 'bob', rating: 1180, result: 'checkmated' },
    termination: 'alice won by checkmate',
    moves: [{ san: 'e4', fenAfter: 'fen-after-e4', clockSecs: 598 }],
    ...overrides,
  }
}

let db: ChessLeakDatabase

beforeEach(async () => {
  db = createDatabase(`test-db-${Math.random()}`)
  await db.open()
})

describe('games table', () => {
  it('round-trips a game', async () => {
    const game = makeGame('game-1')
    await upsertGames(db, [game])
    const fetched = await getGame(db, 'game-1')
    expect(fetched).toEqual(game)
  })

  it('dedupes bulk upserts by uuid', async () => {
    const gameV1 = makeGame('game-1', { termination: 'first import' })
    const gameV1b = makeGame('game-1', { termination: 'second import' })
    const gameV2 = makeGame('game-2')

    await upsertGames(db, [gameV1, gameV1b, gameV2])

    const ids = await getAllGameIds(db)
    expect(ids.sort()).toEqual(['game-1', 'game-2'])

    const fetched = await getGame(db, 'game-1')
    expect(fetched?.termination).toBe('second import')
  })

  it('re-importing the same game id is idempotent', async () => {
    const game = makeGame('game-1')
    await upsertGames(db, [game])
    await upsertGames(db, [game])
    expect(await db.games.count()).toBe(1)
  })
})

describe('moveEvals table', () => {
  it('round-trips an eval keyed by [gameId+ply]', async () => {
    const evalRow: MoveEval = {
      gameId: 'game-1',
      ply: 0,
      pass: 'shallow',
      cp: 35,
      bestLine: ['e4', 'e5'],
      depth: 12,
    }
    await putMoveEval(db, evalRow)
    const fetched = await getMoveEval(db, 'game-1', 0)
    expect(fetched).toEqual(evalRow)
  })

  it('deep pass overwrites shallow for the same ply', async () => {
    await putMoveEval(db, {
      gameId: 'game-1',
      ply: 0,
      pass: 'shallow',
      cp: 35,
      bestLine: [],
      depth: 8,
    })
    await putMoveEval(db, {
      gameId: 'game-1',
      ply: 0,
      pass: 'deep',
      cp: 40,
      bestLine: ['e4'],
      depth: 20,
    })
    const fetched = await getMoveEval(db, 'game-1', 0)
    expect(fetched?.pass).toBe('deep')
    expect(fetched?.cp).toBe(40)
  })

  it('a later shallow write never clobbers an existing deep row', async () => {
    await putMoveEval(db, {
      gameId: 'game-1',
      ply: 0,
      pass: 'deep',
      cp: 40,
      bestLine: ['e4'],
      depth: 20,
    })
    await putMoveEval(db, {
      gameId: 'game-1',
      ply: 0,
      pass: 'shallow',
      cp: 10,
      bestLine: [],
      depth: 8,
    })
    const fetched = await getMoveEval(db, 'game-1', 0)
    expect(fetched?.pass).toBe('deep')
    expect(fetched?.cp).toBe(40)
  })

  it('fetches all evals for a game sorted by ply', async () => {
    await putMoveEval(db, {
      gameId: 'game-1',
      ply: 1,
      pass: 'shallow',
      bestLine: [],
      depth: 8,
    })
    await putMoveEval(db, {
      gameId: 'game-1',
      ply: 0,
      pass: 'shallow',
      bestLine: [],
      depth: 8,
    })
    const evals = await getMoveEvalsForGame(db, 'game-1')
    expect(evals.map((e) => e.ply)).toEqual([0, 1])
  })
})

describe('analysisState table', () => {
  it('transitions status and tracks updatedAt', async () => {
    await setAnalysisStatus(db, 'game-1', 'pending')
    let state = await getAnalysisState(db, 'game-1')
    expect(state?.status).toBe('pending')

    await setAnalysisStatus(db, 'game-1', 'shallow-done')
    state = await getAnalysisState(db, 'game-1')
    expect(state?.status).toBe('shallow-done')

    await setAnalysisStatus(db, 'game-1', 'done')
    state = await getAnalysisState(db, 'game-1')
    expect(state?.status).toBe('done')
  })

  it('finds game ids by status', async () => {
    await setAnalysisStatus(db, 'game-1', 'pending')
    await setAnalysisStatus(db, 'game-2', 'done')
    const pending = await getGameIdsByStatus(db, 'pending')
    expect(pending).toEqual(['game-1'])
  })
})

describe('leaks table (player-scoped)', () => {
  it('round-trips leaks scoped by username', async () => {
    await putLeaks(db, 'alice', [
      {
        leakType: 'hanging-piece',
        events: [{ gameId: 'game-1', ply: 10 }],
        gamesAffected: 1,
        eloCost: 40,
        confidence: 0.5,
        computedAt: 1000,
      },
    ])
    const leaks = await getLeaks(db, 'alice')
    expect(leaks).toHaveLength(1)
    expect(leaks[0]?.username).toBe('alice')
    expect(leaks[0]?.leakType).toBe('hanging-piece')
  })

  it('does not leak across usernames', async () => {
    await putLeaks(db, 'alice', [
      {
        leakType: 'hanging-piece',
        events: [],
        gamesAffected: 1,
        eloCost: 40,
        confidence: 0.5,
        computedAt: 1000,
      },
    ])
    await putLeaks(db, 'bob', [
      {
        leakType: 'time-trouble',
        events: [],
        gamesAffected: 2,
        eloCost: 20,
        confidence: 0.3,
        computedAt: 1000,
      },
    ])
    const aliceLeaks = await getLeaks(db, 'alice')
    const bobLeaks = await getLeaks(db, 'bob')
    expect(aliceLeaks).toHaveLength(1)
    expect(bobLeaks).toHaveLength(1)
    expect(aliceLeaks[0]?.leakType).toBe('hanging-piece')
    expect(bobLeaks[0]?.leakType).toBe('time-trouble')
  })

  it('clearDerived wipes only that profile leaks, leaving games/evals intact', async () => {
    await upsertGames(db, [makeGame('game-1')])
    await putMoveEval(db, {
      gameId: 'game-1',
      ply: 0,
      pass: 'shallow',
      bestLine: [],
      depth: 8,
    })
    await putLeaks(db, 'alice', [
      {
        leakType: 'hanging-piece',
        events: [],
        gamesAffected: 1,
        eloCost: 40,
        confidence: 0.5,
        computedAt: 1000,
      },
    ])
    await putLeaks(db, 'bob', [
      {
        leakType: 'time-trouble',
        events: [],
        gamesAffected: 2,
        eloCost: 20,
        confidence: 0.3,
        computedAt: 1000,
      },
    ])

    await clearDerived(db, 'alice')

    expect(await getLeaks(db, 'alice')).toEqual([])
    expect(await getLeaks(db, 'bob')).toHaveLength(1)
    // Source of truth must be untouched.
    expect(await getGame(db, 'game-1')).toBeDefined()
    expect(await getMoveEvalsForGame(db, 'game-1')).toHaveLength(1)
  })
})

describe('drillCards table (player-scoped)', () => {
  function makeCard(id: string, overrides: Partial<DrillCard> = {}): DrillCard {
    return {
      id,
      username: 'alice',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      sideToMove: 'w',
      solutionLine: ['e4'],
      userMove: 'a3',
      gameId: 'game-1',
      playedAt: 1000,
      srs: { interval: 1, ease: 2.5, dueAt: 2000, reps: 0 },
      ...overrides,
    }
  }

  it('round-trips a drill card', async () => {
    const card = makeCard('card-1')
    await putDrillCard(db, card)
    const cards = await getDrillCards(db, 'alice')
    expect(cards).toEqual([card])
  })

  it('finds due cards via the srs.dueAt index, scoped by username', async () => {
    await putDrillCard(db, makeCard('due-1', { srs: { interval: 1, ease: 2.5, dueAt: 100, reps: 0 } }))
    await putDrillCard(db, makeCard('not-due-1', { srs: { interval: 1, ease: 2.5, dueAt: 9999, reps: 0 } }))
    await putDrillCard(
      db,
      makeCard('other-user-due', {
        id: 'other-user-due',
        username: 'bob',
        srs: { interval: 1, ease: 2.5, dueAt: 100, reps: 0 },
      }),
    )

    const due = await getDueDrillCards(db, 'alice', 500)
    expect(due.map((c) => c.id)).toEqual(['due-1'])
  })
})

describe('profiles and meta (active profile switching)', () => {
  it('upserts and fetches a profile', async () => {
    await upsertProfile(db, { username: 'alice', rating: 1200 })
    const profile = await getProfile(db, 'alice')
    expect(profile?.username).toBe('alice')
    expect(profile?.rating).toBe(1200)
  })

  it('merges partial upserts rather than clobbering', async () => {
    await upsertProfile(db, { username: 'alice', rating: 1200 })
    await upsertProfile(db, { username: 'alice', lastSyncAt: 5000 })
    const profile = await getProfile(db, 'alice')
    expect(profile?.rating).toBe(1200)
    expect(profile?.lastSyncAt).toBe(5000)
  })

  it('get/set activeUsername via the meta singleton', async () => {
    expect(await getActiveUsername(db)).toBeUndefined()
    await setActiveUsername(db, 'alice')
    expect(await getActiveUsername(db)).toBe('alice')
    await setActiveUsername(db, 'bob')
    expect(await getActiveUsername(db)).toBe('bob')
  })

  it('switching active profile does not delete or mutate another profile data', async () => {
    await upsertProfile(db, { username: 'alice', rating: 1200 })
    await upsertProfile(db, { username: 'bob', rating: 900 })
    await putLeaks(db, 'alice', [
      {
        leakType: 'hanging-piece',
        events: [],
        gamesAffected: 1,
        eloCost: 40,
        confidence: 0.5,
        computedAt: 1000,
      },
    ])
    await setActiveUsername(db, 'alice')

    await setActiveUsername(db, 'bob')

    expect(await getActiveUsername(db)).toBe('bob')
    const alice = await getProfile(db, 'alice')
    const bob = await getProfile(db, 'bob')
    expect(alice).toEqual({ username: 'alice', rating: 1200 })
    expect(bob).toEqual({ username: 'bob', rating: 900 })
    expect(await getLeaks(db, 'alice')).toHaveLength(1)
    const allProfiles = await getAllProfiles(db)
    expect(allProfiles).toHaveLength(2)
  })
})
