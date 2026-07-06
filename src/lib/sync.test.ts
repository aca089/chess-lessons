import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from './db/schema'
import { getAllGameIds, getProfile, upsertGames, upsertProfile } from './db'
import { syncUser } from './sync'
import winFixture from '../test/fixtures/win-no-increment.json'

function jsonResponse(body: unknown, init?: { status?: number }): Response {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function makeGame(uuid: string, overrides: Record<string, unknown> = {}) {
  return { ...winFixture, uuid, ...overrides }
}

let db: ChessLeakDatabase

beforeEach(async () => {
  db = createDatabase(`test-sync-db-${Math.random()}`)
  await db.open()
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mockFetch(): ReturnType<typeof vi.fn> {
  return fetch as unknown as ReturnType<typeof vi.fn>
}

describe('syncUser', () => {
  it('on first sync (no lastSyncAt) fetches every archive month and persists new games', async () => {
    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'alice', player_id: 1, url: 'https://chess.com/member/alice' }))
      .mockResolvedValueOnce(jsonResponse({ chess_rapid: { last: { rating: 1400 } } }))
      .mockResolvedValueOnce(
        jsonResponse({
          archives: [
            'https://api.chess.com/pub/player/alice/games/2024/01',
            'https://api.chess.com/pub/player/alice/games/2024/02',
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ games: [makeGame('game-feb')] }))
      .mockResolvedValueOnce(jsonResponse({ games: [makeGame('game-jan')] }))

    const result = await syncUser(db, 'Alice', 5_000_000)

    expect(result.username).toBe('alice')
    expect(result.newGamesCount).toBe(2)
    expect(result.parseFailures).toBe(0)
    expect(result.syncedAt).toBe(5_000_000)

    const ids = await getAllGameIds(db)
    expect(ids.sort()).toEqual(['game-feb', 'game-jan'])

    const profile = await getProfile(db, 'alice')
    expect(profile?.lastSyncAt).toBe(5_000_000)
    expect(profile?.rating).toBe(1400)

    // Newest-first fetch order.
    const monthCalls = fetchMock.mock.calls.map((c) => c[0] as string).filter((u) => u.includes('/games/20'))
    expect(monthCalls[0]).toContain('2024/02')
    expect(monthCalls[1]).toContain('2024/01')
  })

  it('with an existing lastSyncAt only refetches months from the cutoff onward', async () => {
    // lastSyncAt = March 2024 -> cutoff month is March; Jan/Feb archives must not be fetched at all.
    const marchTimestamp = Date.UTC(2024, 2, 15) / 1000 // March 15 2024 UTC
    await upsertProfile(db, { username: 'bob', lastSyncAt: marchTimestamp })

    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'bob', player_id: 2, url: 'https://chess.com/member/bob' }))
      .mockResolvedValueOnce(jsonResponse({ chess_rapid: { last: { rating: 1500 } } }))
      .mockResolvedValueOnce(
        jsonResponse({
          archives: [
            'https://api.chess.com/pub/player/bob/games/2024/01',
            'https://api.chess.com/pub/player/bob/games/2024/02',
            'https://api.chess.com/pub/player/bob/games/2024/03',
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ games: [makeGame('game-march')] }))

    const result = await syncUser(db, 'bob', 6_000_000)

    expect(result.newGamesCount).toBe(1)
    const monthCalls = fetchMock.mock.calls.map((c) => c[0] as string).filter((u) => u.includes('/games/20'))
    // Only March fetched — Jan/Feb are before the cutoff.
    expect(monthCalls).toHaveLength(1)
    expect(monthCalls[0]).toContain('2024/03')
  })

  it('dedupes by uuid: games already in the DB are not re-counted as new', async () => {
    await upsertGames(db, [
      {
        id: 'already-here',
        url: 'https://chess.com/x',
        timeClass: 'rapid',
        timeControl: '600',
        rated: true,
        endTime: 1_000,
        white: { username: 'carol', rating: 1000, result: 'win' },
        black: { username: 'opp', rating: 1000, result: 'checkmated' },
        moves: [],
      },
    ])

    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'carol', player_id: 3, url: 'https://chess.com/member/carol' }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({ archives: ['https://api.chess.com/pub/player/carol/games/2024/04'] }))
      .mockResolvedValueOnce(
        jsonResponse({
          games: [makeGame('already-here'), makeGame('new-game')],
        }),
      )

    const result = await syncUser(db, 'carol', 7_000_000)

    expect(result.newGamesCount).toBe(1)
    const ids = await getAllGameIds(db)
    expect(ids.sort()).toEqual(['already-here', 'new-game'])
  })

  it('counts parse failures without aborting the sync', async () => {
    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'dave', player_id: 4, url: 'https://chess.com/member/dave' }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({ archives: ['https://api.chess.com/pub/player/dave/games/2024/05'] }))
      .mockResolvedValueOnce(
        jsonResponse({
          games: [makeGame('good-game'), makeGame('bad-game', { pgn: '' })],
        }),
      )

    const result = await syncUser(db, 'dave', 8_000_000)

    expect(result.newGamesCount).toBe(1)
    expect(result.parseFailures).toBe(1)
  })

  it('filters out non-rapid / non-chess games', async () => {
    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'erin', player_id: 5, url: 'https://chess.com/member/erin' }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({ archives: ['https://api.chess.com/pub/player/erin/games/2024/06'] }))
      .mockResolvedValueOnce(
        jsonResponse({
          games: [
            makeGame('rapid-1', { time_class: 'rapid', rules: 'chess' }),
            makeGame('blitz-1', { time_class: 'blitz', rules: 'chess' }),
          ],
        }),
      )

    const result = await syncUser(db, 'erin', 9_000_000)

    expect(result.newGamesCount).toBe(1)
    const ids = await getAllGameIds(db)
    expect(ids).toEqual(['rapid-1'])
  })
})
