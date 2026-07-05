// Import orchestration: username -> validated profile -> fetched, parsed,
// persisted games. Wires together src/lib/chesscom, src/lib/pgn, and
// src/lib/db. No React imports in this module (see AGENTS.md conventions).
import {
  filterRapidChessGames,
  getArchives,
  getMonth,
  getProfile as fetchChessComProfile,
  getStats,
  UserNotFound,
  type ChessComGame,
} from './chesscom'
import { INITIAL_IMPORT_GAME_CAP } from './config'
import { type ChessLeakDatabase } from './db/schema'
import { setActiveUsername, upsertGames, upsertProfile } from './db'
import { parseGames } from './pgn'
import type { ChesscomGame, ChesscomPlayerResult } from './pgn'
import type { GameRecord } from './db/types'

export { UserNotFound }

/**
 * The pgn parser's result enum (T004) is a strict subset of the Chess.com
 * API's full `GameResult` enum (T003 added a few outcomes — e.g. `50move`,
 * `lose` — that never appear on rated Rapid games, so the parser doesn't
 * model them). Values outside the parser's enum are exceedingly rare here;
 * fall back to `'lose'`, which is in both enums, rather than widening either
 * owned module's types.
 */
function toParserResult(result: string): ChesscomPlayerResult {
  const known: ChesscomPlayerResult[] = [
    'win',
    'checkmated',
    'agreed',
    'repetition',
    'timeout',
    'resigned',
    'stalemate',
    'lose',
    'insufficient',
    'abandoned',
    'kingofthehill',
    'threecheck',
    'timevsinsufficient',
    'bughousepartnerlose',
  ]
  return (known as string[]).includes(result) ? (result as ChesscomPlayerResult) : 'lose'
}

/** Adapt a Chess.com API game (T003 shape) into the pgn parser's input shape (T004 shape). */
function toParserGame(raw: ChessComGame): ChesscomGame {
  return {
    uuid: raw.uuid,
    url: raw.url,
    pgn: raw.pgn,
    time_class: raw.time_class,
    time_control: raw.time_control,
    rated: raw.rated,
    rules: raw.rules,
    eco: raw.eco,
    end_time: raw.end_time,
    white: {
      username: raw.white.username,
      rating: raw.white.rating,
      result: toParserResult(raw.white.result),
    },
    black: {
      username: raw.black.username,
      rating: raw.black.rating,
      result: toParserResult(raw.black.result),
    },
  }
}

/** Progress snapshot emitted as import proceeds. */
export interface ImportProgress {
  /** Canonical (server-cased) username. */
  username: string
  rating?: number
  avatar?: string
  monthsFetched: number
  monthsTotal: number
  gamesImported: number
  /** Parse failures so far; counted, never fatal (see ARCHITECTURE.md error stance). */
  parseFailures: number
  done: boolean
}

export interface ImportResult {
  username: string
  rating?: number
  avatar?: string
  gamesImported: number
  parseFailures: number
}

function toGameRecord(raw: ChessComGame, parsed: ReturnType<typeof parseGames>['games'][number]): GameRecord {
  return {
    id: parsed.id,
    url: raw.url,
    timeClass: raw.time_class,
    timeControl: raw.time_control,
    rated: raw.rated,
    eco: parsed.eco,
    endTime: parsed.endTime,
    white: parsed.white,
    black: parsed.black,
    termination: parsed.termination,
    moves: parsed.moves.map((m) => ({
      san: m.san,
      fenAfter: m.fenAfter,
      clockSecs: m.clockSecs,
    })),
  }
}

/** Parse a `YYYY/MM` archive URL suffix into { year, month }. Newest-first sort key. */
function parseArchiveUrl(url: string): { year: number; month: number } | undefined {
  const match = /\/(\d{4})\/(\d{2})$/.exec(url)
  if (!match) return undefined
  return { year: Number(match[1]), month: Number(match[2]) }
}

/**
 * Import a Chess.com user's Rapid games: validate the profile exists, then
 * fetch archive months newest-first, filter to rated-agnostic rapid+chess
 * games, parse, and persist as each month arrives — capped at
 * INITIAL_IMPORT_GAME_CAP total games. Never throws for parse failures
 * (counted instead); throws UserNotFound for a missing profile and
 * ChessComRequestError for network failures, both of which the UI can
 * present as inline states (see ARCHITECTURE.md error handling stance).
 */
export async function importUser(
  db: ChessLeakDatabase,
  username: string,
  onProgress?: (progress: ImportProgress) => void,
): Promise<ImportResult> {
  // Let a missing user surface as UserNotFound before we touch anything else.
  const profile = await fetchChessComProfile(username)
  const canonicalUsername = profile.username

  const stats = await getStats(canonicalUsername).catch(() => undefined)
  const rating = stats?.chess_rapid?.last?.rating

  await upsertProfile(db, {
    username: canonicalUsername,
    rating,
    lastSyncAt: Date.now(),
  })
  await setActiveUsername(db, canonicalUsername)

  const { archives } = await getArchives(canonicalUsername)
  const monthsNewestFirst = [...archives].sort((a, b) => {
    const parsedA = parseArchiveUrl(a)
    const parsedB = parseArchiveUrl(b)
    if (!parsedA || !parsedB) return 0
    return parsedB.year * 12 + parsedB.month - (parsedA.year * 12 + parsedA.month)
  })

  let gamesImported = 0
  let parseFailures = 0
  let monthsFetched = 0

  const emit = (done: boolean) => {
    onProgress?.({
      username: canonicalUsername,
      rating,
      avatar: profile.avatar,
      monthsFetched,
      monthsTotal: monthsNewestFirst.length,
      gamesImported,
      parseFailures,
      done,
    })
  }

  for (const archiveUrl of monthsNewestFirst) {
    if (gamesImported >= INITIAL_IMPORT_GAME_CAP) break

    const parsedMonth = parseArchiveUrl(archiveUrl)
    if (!parsedMonth) continue

    const { games: rawGames } = await getMonth(canonicalUsername, parsedMonth.year, parsedMonth.month)
    monthsFetched += 1

    const rapidGames = filterRapidChessGames(rawGames)
    const remainingCapacity = INITIAL_IMPORT_GAME_CAP - gamesImported
    const gamesToImport = rapidGames.slice(0, remainingCapacity)

    const { games: parsedGames, failures } = parseGames(gamesToImport.map(toParserGame))
    parseFailures += failures.length

    if (parsedGames.length > 0) {
      const byId = new Map(gamesToImport.map((g) => [g.uuid, g]))
      const records = parsedGames
        .map((parsed) => {
          const raw = byId.get(parsed.id)
          return raw ? toGameRecord(raw, parsed) : undefined
        })
        .filter((r): r is GameRecord => r !== undefined)
      await upsertGames(db, records)
      gamesImported += records.length
    }

    emit(false)
  }

  emit(true)

  return {
    username: canonicalUsername,
    rating,
    avatar: profile.avatar,
    gamesImported,
    parseFailures,
  }
}
