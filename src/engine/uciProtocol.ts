// Pure UCI protocol parsing. No React imports, no Worker/DOM APIs — unit-testable in isolation.
// Nothing outside src/engine speaks UCI; this module is the only place that understands the wire format.
import { Chess } from 'chess.js'

/** One parsed `info` line from Stockfish, taken at face value (not yet normalized to a perspective). */
export interface UciInfo {
  depth?: number
  /** Centipawn score exactly as reported by the engine (from the perspective of the side to move). */
  cp?: number
  /** Mate-in-N exactly as reported by the engine (positive = engine's side mates, negative = gets mated). */
  mate?: number
  /** Principal variation, as UCI long-algebraic moves (e.g. "e2e4"), in order. */
  pv?: string[]
}

/** Result of a completed `go` search: the raw engine-perspective score plus the best move found. */
export interface UciSearchResult {
  depth: number
  cp?: number
  mate?: number
  /** Principal variation as UCI long-algebraic moves, from the position the search started at. */
  pv: string[]
  bestMove: string
}

/**
 * Parse a single `info ...` UCI line into its structured fields.
 * Unknown/absent fields are omitted. Returns null if the line has no usable info (e.g. `info string ...`).
 */
export function parseInfoLine(line: string): UciInfo | null {
  if (!line.startsWith('info')) return null
  const tokens = line.trim().split(/\s+/)
  const info: UciInfo = {}

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i]
    if (tok === 'depth') {
      const v = tokens[++i]
      if (v !== undefined) info.depth = Number(v)
    } else if (tok === 'score') {
      const kind = tokens[++i]
      const v = tokens[++i]
      if (kind === 'cp' && v !== undefined) {
        info.cp = Number(v)
      } else if (kind === 'mate' && v !== undefined) {
        info.mate = Number(v)
      }
    } else if (tok === 'pv') {
      info.pv = tokens.slice(i + 1)
      break // pv is always the last field on the line
    } else if (tok === 'string') {
      // `info string ...` is a free-text diagnostic line; nothing structured to parse.
      return null
    }
  }

  if (info.depth === undefined && info.cp === undefined && info.mate === undefined && info.pv === undefined) {
    return null
  }
  return info
}

/** Parse a `bestmove <move> [ponder <move>]` line. Returns null if the line doesn't match. */
export function parseBestMoveLine(line: string): { bestMove: string; ponder?: string } | null {
  const match = line.trim().match(/^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/)
  if (!match) return null
  const bestMove = match[1]
  if (bestMove === undefined) return null
  const result: { bestMove: string; ponder?: string } = { bestMove }
  if (match[2] !== undefined) result.ponder = match[2]
  return result
}

/**
 * Convert a UCI long-algebraic move list, applied from a starting FEN, into SAN notation.
 * Stops (and returns the moves converted so far) if a move is illegal — this can happen if the
 * engine's pv runs past a mate or the position is otherwise exhausted.
 */
export function uciLineToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen)
  const sanMoves: string[] = []
  for (const uciMove of uciMoves) {
    const from = uciMove.slice(0, 2)
    const to = uciMove.slice(2, 4)
    const promotion = uciMove.length > 4 ? uciMove.slice(4, 5) : undefined
    try {
      const moveResult = chess.move({ from, to, promotion })
      if (!moveResult) break
      sanMoves.push(moveResult.san)
    } catch {
      break
    }
  }
  return sanMoves
}

/**
 * Normalize an engine-reported score to the perspective of the side to move in the given FEN.
 *
 * Stockfish always reports `score cp`/`score mate` from the perspective of the side whose turn it
 * is to move *in the position being searched*. Because the engine worker in this app always issues
 * a fresh `position fen <fen>` before each `go`, the side to move during search is exactly the side
 * to move in `fen` — so the raw score already matches that convention. This function exists (a) to
 * make that invariant explicit and testable, and (b) as the single seam to adjust if a caller ever
 * searches after applying moves (perspective would then alternate per ply). Do not remove it as
 * "redundant" — it is the fix point for the classic perspective-flip bug.
 */
export function normalizeToSideToMove(
  fen: string,
  score: { cp?: number; mate?: number },
): { cp?: number; mate?: number } {
  const sideToMove = fen.split(' ')[1]
  if (sideToMove !== 'w' && sideToMove !== 'b') {
    throw new Error(`Invalid FEN, cannot determine side to move: ${fen}`)
  }
  // The engine's `go` is always issued immediately after `position fen <fen>`, so the score is
  // already reported from `sideToMove`'s perspective. No sign flip needed; see doc comment above.
  const result: { cp?: number; mate?: number } = {}
  if (score.cp !== undefined) result.cp = score.cp
  if (score.mate !== undefined) result.mate = score.mate
  return result
}
