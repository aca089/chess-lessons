// PGN parser: PGN to normalized Game (moves, %clk clocks, metadata).
// No React imports in this module (see AGENTS.md conventions).
import { Chess } from 'chess.js'
import { computeTimeSpent, parseClockComment, parseTimeControl } from './clock'
import type { ChesscomGame, Game, GameMove, ParseBatchResult, ParseFailure } from './types'

export type {
  ChesscomGame,
  ChesscomPlayerResult,
  Game,
  GameMove,
  ParseBatchResult,
  ParseFailure,
  PlayerInfo,
  TimeControl,
} from './types'

function fail(uuid: string | undefined, reason: string): ParseFailure {
  return { uuid, reason }
}

/**
 * Parse a raw Chess.com game object into the normalized Game model.
 * Never throws — malformed input produces a ParseFailure instead.
 */
export function parseGame(raw: ChesscomGame): Game | ParseFailure {
  if (!raw || typeof raw.pgn !== 'string' || raw.pgn.trim() === '') {
    return fail(raw?.uuid, 'missing or empty pgn')
  }
  if (!raw.uuid) {
    return fail(undefined, 'missing uuid')
  }

  const chess = new Chess()
  try {
    chess.loadPgn(raw.pgn)
  } catch (err) {
    return fail(raw.uuid, `unparsable pgn: ${err instanceof Error ? err.message : String(err)}`)
  }

  const headers = chess.getHeaders()
  const history = chess.history({ verbose: true })
  const comments = chess.getComments()

  if (history.length !== comments.length) {
    return fail(raw.uuid, 'move count does not match comment count (unexpected PGN shape)')
  }

  const timeControl = parseTimeControl(raw.time_control ?? headers.TimeControl ?? '')

  const moves: GameMove[] = []
  let prevClockSecs = timeControl.baseSecs
  for (let i = 0; i < history.length; i++) {
    const move = history[i]
    const comment = comments[i]
    if (!move || !comment) {
      return fail(raw.uuid, `missing move or comment at ply ${i + 1}`)
    }
    const clockSecs = parseClockComment(comment.comment)
    if (clockSecs === undefined) {
      return fail(raw.uuid, `move ${i + 1} (${move.san}) missing %clk comment`)
    }
    const timeSpentSecs = computeTimeSpent(prevClockSecs, clockSecs, timeControl.incrementSecs)
    moves.push({
      ply: i + 1,
      san: move.san,
      fenAfter: move.after,
      clockSecs,
      timeSpentSecs,
    })
    prevClockSecs = clockSecs
  }

  const white = raw.white ?? {
    username: headers.White ?? '',
    rating: Number(headers.WhiteElo) || 0,
    result: 'win' as const,
  }
  const black = raw.black ?? {
    username: headers.Black ?? '',
    rating: Number(headers.BlackElo) || 0,
    result: 'win' as const,
  }

  if (!white.username || !black.username) {
    return fail(raw.uuid, 'missing player username')
  }

  return {
    id: raw.uuid,
    white: { username: white.username, rating: white.rating, result: white.result },
    black: { username: black.username, rating: black.rating, result: black.result },
    // Chess.com's JSON `eco` field is actually a URL (like the PGN's ECOUrl header),
    // not the short code — the short code only appears in the PGN `ECO` header.
    eco: headers.ECO,
    ecoUrl: headers.ECOUrl ?? raw.eco,
    timeControl,
    endTime: raw.end_time,
    termination: headers.Termination,
    moves,
  }
}

/** Parse a batch of raw games, separating successes from failures. Never throws. */
export function parseGames(raws: ChesscomGame[]): ParseBatchResult {
  const games: Game[] = []
  const failures: ParseFailure[] = []
  for (const raw of raws) {
    const result = parseGame(raw)
    if ('reason' in result) {
      failures.push(result)
    } else {
      games.push(result)
    }
  }
  return { games, failures }
}
