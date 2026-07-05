// Chess.com public API client. This is the only module allowed to talk to
// the Chess.com API (see AGENTS.md). All requests are serialized through
// the queue in ./queue.
import { enqueue } from './queue'
import type {
  ChessComArchivesResponse,
  ChessComGame,
  ChessComMonthResponse,
  ChessComProfile,
  ChessComStats,
} from './types'

const BASE_URL = 'https://api.chess.com/pub'

/** Fetch a player's public profile. Throws UserNotFound on 404. */
export function getProfile(username: string): Promise<ChessComProfile> {
  const lower = username.toLowerCase()
  return enqueue<ChessComProfile>(`${BASE_URL}/player/${lower}`, {
    treat404AsUserNotFound: username,
  })
}

/** Fetch a player's per-time-class stats (ratings, records). */
export function getStats(username: string): Promise<ChessComStats> {
  const lower = username.toLowerCase()
  return enqueue<ChessComStats>(`${BASE_URL}/player/${lower}/stats`, {
    treat404AsUserNotFound: username,
  })
}

/** List the monthly archive URLs available for a player. */
export function getArchives(username: string): Promise<ChessComArchivesResponse> {
  const lower = username.toLowerCase()
  return enqueue<ChessComArchivesResponse>(`${BASE_URL}/player/${lower}/games/archives`, {
    treat404AsUserNotFound: username,
  })
}

/** Fetch all games for a player in a given calendar month (1-12). */
export function getMonth(username: string, year: number, month: number): Promise<ChessComMonthResponse> {
  const lower = username.toLowerCase()
  const mm = String(month).padStart(2, '0')
  return enqueue<ChessComMonthResponse>(`${BASE_URL}/player/${lower}/games/${year}/${mm}`, {
    treat404AsUserNotFound: username,
  })
}

/**
 * Keep only Rapid, standard-chess games. Chess.com's monthly responses can
 * include other time classes and rule variants (chess960, bughouse, etc.)
 * that the app never analyzes.
 */
export function filterRapidChessGames(games: ChessComGame[]): ChessComGame[] {
  return games.filter((game) => game.time_class === 'rapid' && game.rules === 'chess')
}
