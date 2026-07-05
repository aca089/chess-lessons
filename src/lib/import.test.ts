import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from './db/schema'
import { getActiveUsername, getAllGameIds, getProfile } from './db'
import { UserNotFound, importUser } from './import'
import { INITIAL_IMPORT_GAME_CAP } from './config'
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
  db = createDatabase(`test-import-db-${Math.random()}`)
  await db.open()
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mockFetch(): ReturnType<typeof vi.fn> {
  return fetch as unknown as ReturnType<typeof vi.fn>
}

describe('importUser', () => {
  it('imports games newest-first, persists them, and activates the profile', async () => {
    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'alice', player_id: 1, url: 'https://chess.com/member/alice', avatar: 'https://img/alice.png' }))
      .mockResolvedValueOnce(jsonResponse({ chess_rapid: { last: { rating: 1400 } } }))
      .mockResolvedValueOnce(
        jsonResponse({
          archives: [
            'https://api.chess.com/pub/player/alice/games/2024/01',
            'https://api.chess.com/pub/player/alice/games/2024/02',
          ],
        }),
      )
      // Newest month fetched first: 2024/02
      .mockResolvedValueOnce(jsonResponse({ games: [makeGame('game-feb')] }))
      .mockResolvedValueOnce(jsonResponse({ games: [makeGame('game-jan')] }))

    const progressEvents: boolean[] = []
    const result = await importUser(db, 'Alice', (p) => progressEvents.push(p.done))

    expect(result.username).toBe('alice')
    expect(result.rating).toBe(1400)
    expect(result.avatar).toBe('https://img/alice.png')
    expect(result.gamesImported).toBe(2)
    expect(result.parseFailures).toBe(0)

    const ids = await getAllGameIds(db)
    expect(ids.sort()).toEqual(['game-feb', 'game-jan'])

    expect(await getActiveUsername(db)).toBe('alice')
    const profile = await getProfile(db, 'alice')
    expect(profile?.rating).toBe(1400)

    // Fetch order proves newest-first: 2024/02 before 2024/01.
    const monthCalls = fetchMock.mock.calls.map((c) => c[0] as string).filter((u) => u.includes('/games/20'))
    expect(monthCalls[0]).toContain('2024/02')
    expect(monthCalls[1]).toContain('2024/01')

    // Progress emitted at least once mid-import and once at the end.
    expect(progressEvents.at(-1)).toBe(true)
    expect(progressEvents.filter((d) => d === false).length).toBeGreaterThan(0)
  })

  it('surfaces UserNotFound for a nonexistent username without touching the db', async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'not found' }, { status: 404 }))

    await expect(importUser(db, 'nosuchuser')).rejects.toBeInstanceOf(UserNotFound)
    expect(await getActiveUsername(db)).toBeUndefined()
  })

  it('counts parse failures without aborting the batch', async () => {
    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'bob', player_id: 2, url: 'https://chess.com/member/bob' }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({ archives: ['https://api.chess.com/pub/player/bob/games/2024/03'] }))
      .mockResolvedValueOnce(
        jsonResponse({
          games: [makeGame('good-game'), makeGame('bad-game', { pgn: '' })],
        }),
      )

    const result = await importUser(db, 'bob')

    expect(result.gamesImported).toBe(1)
    expect(result.parseFailures).toBe(1)
    const ids = await getAllGameIds(db)
    expect(ids).toEqual(['good-game'])
  })

  it('stops importing once the game cap is reached', async () => {
    const fetchMock = mockFetch()
    const capGames = Array.from({ length: INITIAL_IMPORT_GAME_CAP + 5 }, (_, i) => makeGame(`game-${i}`))

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'cap-user', player_id: 3, url: 'https://chess.com/member/cap-user' }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({ archives: ['https://api.chess.com/pub/player/cap-user/games/2024/04'] }))
      .mockResolvedValueOnce(jsonResponse({ games: capGames }))

    const result = await importUser(db, 'cap-user')

    expect(result.gamesImported).toBe(INITIAL_IMPORT_GAME_CAP)
    const ids = await getAllGameIds(db)
    expect(ids).toHaveLength(INITIAL_IMPORT_GAME_CAP)
  })

  it('filters out non-rapid / non-chess games before counting toward the cap', async () => {
    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ username: 'carol', player_id: 4, url: 'https://chess.com/member/carol' }))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({ archives: ['https://api.chess.com/pub/player/carol/games/2024/05'] }))
      .mockResolvedValueOnce(
        jsonResponse({
          games: [
            makeGame('rapid-1', { time_class: 'rapid', rules: 'chess' }),
            makeGame('blitz-1', { time_class: 'blitz', rules: 'chess' }),
            makeGame('variant-1', { time_class: 'rapid', rules: 'chess960' }),
          ],
        }),
      )

    const result = await importUser(db, 'carol')

    expect(result.gamesImported).toBe(1)
    const ids = await getAllGameIds(db)
    expect(ids).toEqual(['rapid-1'])
  })
})
