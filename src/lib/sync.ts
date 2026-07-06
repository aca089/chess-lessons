// Incremental sync: the return-visit loop (T018). Fetches only the archive
// months that could contain new games since the profile's last sync
// (docs/reference/chesscom-api.md: "incremental sync = refetch current month
// (and any month after lastSyncAt), then dedupe by uuid"), persists them, and
// leaves prioritization to the existing pipeline — `AnalysisPipeline.analyzeAll`
// already orders every unanalyzed game newest-first (ARCHITECTURE.md), so
// freshly-synced games (which have the newest `endTime`) are naturally
// analyzed ahead of any older unfinished backfill without any pipeline change.
// No React imports in this module (see AGENTS.md conventions).
import {
  filterRapidChessGames,
  getArchives,
  getMonth,
  getProfile as fetchChessComProfile,
  getStats,
  type ChessComGame,
} from './chesscom'
import { type ChessLeakDatabase } from './db/schema'
import { getAllGameIds, getProfile, upsertGames, upsertProfile } from './db'
import { parseGames } from './pgn'
import type { ChesscomGame, ChesscomPlayerResult } from './pgn'
import type { GameRecord } from './db/types'

/**
 * The pgn parser's result enum (T004) is a strict subset of the Chess.com API's
 * full `GameResult` enum. Same conservative fallback `src/lib/import.ts`'s
 * `toParserResult` uses, duplicated here rather than importing from
 * `import.ts` (out of this task's `## Files` scope) or widening either owned
 * module's types.
 */
const KNOWN_RESULTS: ChesscomPlayerResult[] = [
  'win', 'checkmated', 'agreed', 'repetition', 'timeout', 'resigned', 'stalemate', 'lose',
  'insufficient', 'abandoned', 'kingofthehill', 'threecheck', 'timevsinsufficient',
  'bughousepartnerlose',
]

function toParserResult(result: string): ChesscomPlayerResult {
  return (KNOWN_RESULTS as string[]).includes(result) ? (result as ChesscomPlayerResult) : 'lose'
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

/** Parse a `YYYY/MM` archive URL suffix into { year, month }. */
function parseArchiveUrl(url: string): { year: number; month: number } | undefined {
  const match = /\/(\d{4})\/(\d{2})$/.exec(url)
  if (!match) return undefined
  return { year: Number(match[1]), month: Number(match[2]) }
}

/** Sort key for a { year, month } pair, ascending. */
function monthKey({ year, month }: { year: number; month: number }): number {
  return year * 12 + month
}

/**
 * Which archive months could contain games newer than `lastSyncAt`: the
 * current calendar month always (an in-progress month keeps gaining games),
 * plus any month whose own period starts after `lastSyncAt` — i.e. every
 * month from the one containing `lastSyncAt` onward. If `lastSyncAt` is
 * undefined (first sync, or a profile predating this field), every archive
 * month is treated as needing a fetch — the same "no way to know what's new"
 * conservative default incremental sync must fall back to.
 */
function monthsToRefetch(
  archives: string[],
  lastSyncAt: number | undefined,
): string[] {
  if (lastSyncAt === undefined) return archives

  const cutoff = new Date(lastSyncAt * 1000)
  const cutoffKey = monthKey({ year: cutoff.getUTCFullYear(), month: cutoff.getUTCMonth() + 1 })

  return archives.filter((url) => {
    const parsed = parseArchiveUrl(url)
    if (!parsed) return true // unparseable url: conservative, refetch it
    return monthKey(parsed) >= cutoffKey
  })
}

/** Result of one incremental sync run. */
export interface SyncResult {
  username: string
  rating?: number
  /** New games fetched, parsed, and persisted this run (already-known uuids are excluded). */
  newGamesCount: number
  parseFailures: number
  syncedAt: number
}

/**
 * Incrementally syncs `username`'s Rapid games: refetches archive months from
 * `lastSyncAt` onward (falling back to every month on first sync), dedupes
 * against games already in the DB, parses and persists only the new ones, and
 * bumps `lastSyncAt`. Does not queue analysis explicitly — `upsertGames`
 * leaves new games in `analysisState` limbo (no row = 'pending' per
 * `getAnalysisState`'s default), which `AnalysisPipeline.analyzeAll` already
 * picks up and orders newest-first ahead of any older unfinished backfill on
 * its next run (see module doc comment above).
 */
export async function syncUser(
  db: ChessLeakDatabase,
  username: string,
  now: number = Date.now(),
): Promise<SyncResult> {
  const profile = await getProfile(db, username)
  const chessComProfile = await fetchChessComProfile(username)
  const canonicalUsername = chessComProfile.username

  const stats = await getStats(canonicalUsername).catch(() => undefined)
  const rating = stats?.chess_rapid?.last?.rating

  const { archives } = await getArchives(canonicalUsername)
  const monthsNewestFirst = monthsToRefetch(archives, profile?.lastSyncAt).sort((a, b) => {
    const parsedA = parseArchiveUrl(a)
    const parsedB = parseArchiveUrl(b)
    if (!parsedA || !parsedB) return 0
    return monthKey(parsedB) - monthKey(parsedA)
  })

  const existingIds = new Set(await getAllGameIds(db))

  let newGamesCount = 0
  let parseFailures = 0

  for (const archiveUrl of monthsNewestFirst) {
    const parsedMonth = parseArchiveUrl(archiveUrl)
    if (!parsedMonth) continue

    const { games: rawGames } = await getMonth(canonicalUsername, parsedMonth.year, parsedMonth.month)
    const rapidGames = filterRapidChessGames(rawGames).filter((g) => !existingIds.has(g.uuid))
    if (rapidGames.length === 0) continue

    const { games: parsedGames, failures } = parseGames(rapidGames.map(toParserGame))
    parseFailures += failures.length

    if (parsedGames.length > 0) {
      const byId = new Map(rapidGames.map((g) => [g.uuid, g]))
      const records = parsedGames
        .map((parsed) => {
          const raw = byId.get(parsed.id)
          return raw ? toGameRecord(raw, parsed) : undefined
        })
        .filter((r): r is GameRecord => r !== undefined)
      await upsertGames(db, records)
      for (const r of records) existingIds.add(r.id)
      newGamesCount += records.length
    }
  }

  await upsertProfile(db, {
    username: canonicalUsername,
    rating,
    lastSyncAt: now,
  })

  return {
    username: canonicalUsername,
    rating,
    newGamesCount,
    parseFailures,
    syncedAt: now,
  }
}
