import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getArchives, getMonth, getProfile, getStats, filterRapidChessGames } from './client'
import { UserNotFound, ChessComRequestError } from './errors'
import type { ChessComGame } from './types'

function jsonResponse(body: unknown, init?: { status?: number }): Response {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function makeGame(overrides: Partial<ChessComGame>): ChessComGame {
  return {
    uuid: 'abc-123',
    url: 'https://www.chess.com/game/live/1',
    pgn: '1. e4 e5',
    time_class: 'rapid',
    time_control: '600',
    rated: true,
    rules: 'chess',
    end_time: 1700000000,
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    white: { username: 'alice', rating: 1500, result: 'win' },
    black: { username: 'bob', rating: 1490, result: 'checkmated' },
    ...overrides,
  }
}

describe('chesscom client', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('happy path: getProfile resolves with the profile payload', async () => {
    const mockFetch = fetch as unknown as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ username: 'alice', player_id: 1, url: 'https://chess.com/member/alice' }),
    )

    const profile = await getProfile('Alice')

    expect(profile.username).toBe('alice')
    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, options] = mockFetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.chess.com/pub/player/alice')
    expect((options.headers as Record<string, string>)['User-Agent']).toMatch(/chess-leak-finder/)
  })

  it('404 on profile surfaces as a typed UserNotFound, distinct from network failure', async () => {
    const mockFetch = fetch as unknown as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(jsonResponse({ message: 'not found' }, { status: 404 }))

    await expect(getProfile('nosuchuser')).rejects.toBeInstanceOf(UserNotFound)
  })

  it('retries on 429 then succeeds', async () => {
    const mockFetch = fetch as unknown as ReturnType<typeof vi.fn>
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ message: 'rate limited' }, { status: 429 }))
      .mockResolvedValueOnce(jsonResponse({ archives: ['https://api.chess.com/pub/player/alice/games/2024/01'] }))

    const promise = getArchives('alice')
    // Advance past the backoff delay so the retry can proceed.
    await vi.runAllTimersAsync()
    const result = await promise

    expect(result.archives).toHaveLength(1)
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('exhausts retries on persistent 5xx and throws ChessComRequestError', async () => {
    const mockFetch = fetch as unknown as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValue(jsonResponse({ message: 'server error' }, { status: 503 }))

    const promise = getStats('alice')
    const expectation = expect(promise).rejects.toBeInstanceOf(ChessComRequestError)
    await vi.runAllTimersAsync()
    await expectation

    expect(mockFetch).toHaveBeenCalledTimes(3)
  })

  it('getMonth pads single-digit months and lowercases the username', async () => {
    const mockFetch = fetch as unknown as ReturnType<typeof vi.fn>
    mockFetch.mockResolvedValueOnce(jsonResponse({ games: [] }))

    await getMonth('Alice', 2024, 3)

    const [url] = mockFetch.mock.calls[0] as [string]
    expect(url).toBe('https://api.chess.com/pub/player/alice/games/2024/03')
  })

  it('filterRapidChessGames keeps only rapid + standard chess games', () => {
    const games = [
      makeGame({ uuid: '1', time_class: 'rapid', rules: 'chess' }),
      makeGame({ uuid: '2', time_class: 'blitz', rules: 'chess' }),
      makeGame({ uuid: '3', time_class: 'rapid', rules: 'chess960' }),
      makeGame({ uuid: '4', time_class: 'bullet', rules: 'bughouse' }),
    ]

    const filtered = filterRapidChessGames(games)

    expect(filtered.map((g) => g.uuid)).toEqual(['1'])
  })
})
