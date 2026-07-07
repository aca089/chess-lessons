import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from './schema'
import {
  getActiveUsername,
  getAllGameIds,
  getAllProfiles,
  getAnalysisState,
  getDrillCards,
  getGame,
  getLeaks,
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
import { deleteProfileData, eraseAllData, previewProfileDeletion } from './dataManagement'
import type { DrillCard, GameRecord } from './types'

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

function makeCard(id: string, username: string, gameId: string): DrillCard {
  return {
    id,
    username,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    sideToMove: 'w',
    solutionLine: ['e4'],
    userMove: 'a3',
    gameId,
    playedAt: 1000,
    srs: { interval: 1, ease: 2.5, dueAt: 2000, reps: 0 },
  }
}

let db: ChessLeakDatabase

beforeEach(async () => {
  db = createDatabase(`test-datamgmt-${Math.random()}`)
  await db.open()
})

describe('previewProfileDeletion', () => {
  it('counts games played and how many are exclusive to this profile', async () => {
    // game-1: alice vs bob (shared, if bob is also a local profile)
    // game-2: alice vs carol (exclusive to alice, since carol has no profile row)
    await upsertGames(db, [
      makeGame('game-1', { white: { username: 'alice', rating: 1200, result: 'win' }, black: { username: 'bob', rating: 1180, result: 'checkmated' } }),
      makeGame('game-2', { white: { username: 'alice', rating: 1200, result: 'win' }, black: { username: 'carol', rating: 1000, result: 'resigned' } }),
    ])
    await upsertProfile(db, { username: 'alice' })
    await upsertProfile(db, { username: 'bob' })

    const preview = await previewProfileDeletion(db, 'alice')
    expect(preview.username).toBe('alice')
    expect(preview.gameCount).toBe(2)
    expect(preview.exclusiveGameCount).toBe(1)
  })
})

describe('deleteProfileData', () => {
  it('removes the profile row, its leaks, and its drill cards', async () => {
    await upsertProfile(db, { username: 'alice', rating: 1200 })
    await putLeaks(db, 'alice', [
      { leakType: 'hanging-piece', events: [], gamesAffected: 1, eloCost: 40, confidence: 0.5, computedAt: 1000 },
    ])
    await putDrillCard(db, makeCard('card-1', 'alice', 'game-1'))

    await deleteProfileData(db, 'alice')

    expect(await getProfile(db, 'alice')).toBeUndefined()
    expect(await getLeaks(db, 'alice')).toEqual([])
    expect(await getDrillCards(db, 'alice')).toEqual([])
  })

  it('deletes games/moveEvals/analysisState not referenced by another profile', async () => {
    await upsertGames(db, [makeGame('game-1')])
    await putMoveEval(db, { gameId: 'game-1', ply: 0, pass: 'shallow', bestLine: [], depth: 8 })
    await setAnalysisStatus(db, 'game-1', 'done')
    await upsertProfile(db, { username: 'alice' })
    // bob has no profile row, so game-1 is exclusive to alice.

    await deleteProfileData(db, 'alice')

    expect(await getGame(db, 'game-1')).toBeUndefined()
    expect(await getMoveEvalsForGame(db, 'game-1')).toEqual([])
    expect(await getAnalysisState(db, 'game-1')).toBeUndefined()
  })

  it('keeps a shared game intact when the other player is also a local profile', async () => {
    await upsertGames(db, [makeGame('game-1')])
    await putMoveEval(db, { gameId: 'game-1', ply: 0, pass: 'shallow', bestLine: [], depth: 8 })
    await upsertProfile(db, { username: 'alice' })
    await upsertProfile(db, { username: 'bob' })

    await deleteProfileData(db, 'alice')

    expect(await getGame(db, 'game-1')).toBeDefined()
    expect(await getMoveEvalsForGame(db, 'game-1')).toHaveLength(1)
    expect(await getProfile(db, 'bob')).toBeDefined()
  })

  it('clears activeUsername if it pointed at the deleted profile', async () => {
    await upsertProfile(db, { username: 'alice' })
    await setActiveUsername(db, 'alice')

    await deleteProfileData(db, 'alice')

    expect(await getActiveUsername(db)).toBeUndefined()
  })

  it('leaves activeUsername untouched if it points elsewhere', async () => {
    await upsertProfile(db, { username: 'alice' })
    await upsertProfile(db, { username: 'bob' })
    await setActiveUsername(db, 'bob')

    await deleteProfileData(db, 'alice')

    expect(await getActiveUsername(db)).toBe('bob')
  })

  it("deleting profile A leaves profile B's report (leaks) identical", async () => {
    await upsertGames(db, [
      makeGame('game-a', { white: { username: 'alice', rating: 1200, result: 'win' }, black: { username: 'zed', rating: 1000, result: 'resigned' } }),
      makeGame('game-b', { white: { username: 'bob', rating: 1300, result: 'win' }, black: { username: 'zed', rating: 1000, result: 'resigned' } }),
    ])
    await upsertProfile(db, { username: 'alice' })
    await upsertProfile(db, { username: 'bob' })
    await putLeaks(db, 'alice', [
      { leakType: 'hanging-piece', events: [{ gameId: 'game-a', ply: 5 }], gamesAffected: 1, eloCost: 40, confidence: 0.5, computedAt: 1000 },
    ])
    await putLeaks(db, 'bob', [
      { leakType: 'time-trouble', events: [{ gameId: 'game-b', ply: 30 }], gamesAffected: 1, eloCost: 20, confidence: 0.3, computedAt: 2000 },
    ])
    const bobLeaksBefore = await getLeaks(db, 'bob')

    await deleteProfileData(db, 'alice')

    const bobLeaksAfter = await getLeaks(db, 'bob')
    expect(bobLeaksAfter).toEqual(bobLeaksBefore)
    expect(await getGame(db, 'game-b')).toBeDefined()
  })

  it('is idempotent when the profile does not exist', async () => {
    await expect(deleteProfileData(db, 'nobody')).resolves.toBeUndefined()
  })
})

describe('eraseAllData', () => {
  it('wipes every table and returns a working fresh instance under the same name', async () => {
    const name = db.name
    await upsertGames(db, [makeGame('game-1')])
    await upsertProfile(db, { username: 'alice' })
    await setActiveUsername(db, 'alice')
    await putLeaks(db, 'alice', [
      { leakType: 'hanging-piece', events: [], gamesAffected: 1, eloCost: 40, confidence: 0.5, computedAt: 1000 },
    ])

    const fresh = await eraseAllData(db)

    expect(fresh.name).toBe(name)
    expect(await getAllGameIds(fresh)).toEqual([])
    expect(await getAllProfiles(fresh)).toEqual([])
    expect(await getActiveUsername(fresh)).toBeUndefined()
    expect(await getLeaks(fresh, 'alice')).toEqual([])
  })

  it('supports the delete-then-reopen sequence: a fresh username can be imported immediately', async () => {
    await upsertProfile(db, { username: 'alice' })
    const fresh = await eraseAllData(db)

    // Regression test for the classic Dexie "stale connection handle" bug:
    // importing a brand-new profile right after erase must work without a
    // DatabaseClosedError or hang.
    await upsertProfile(fresh, { username: 'newuser', rating: 900 })
    await setActiveUsername(fresh, 'newuser')

    expect(await getProfile(fresh, 'newuser')).toEqual({ username: 'newuser', rating: 900 })
    expect(await getActiveUsername(fresh)).toBe('newuser')
  })
})
