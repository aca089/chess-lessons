// Pure position-list builder for the "steppable line" UI (T038's "Why this
// works" / "Why your move doesn't work" panels): given a starting FEN and a
// line of SAN moves, returns the FEN at each step (including the starting
// position at index 0) so the panel can show a slider/step control without
// re-deriving chess.js state in the component itself. No React imports.
import { Chess } from 'chess.js'

/** FENs for the starting position and after each move in `line`, in order (index 0 = start). */
export function lineStepPositions(startFen: string, line: string[]): string[] {
  const positions: string[] = [startFen]
  let chess: Chess
  try {
    chess = new Chess(startFen)
  } catch {
    return positions
  }
  for (const san of line) {
    try {
      chess.move(san)
    } catch {
      break
    }
    positions.push(chess.fen())
  }
  return positions
}
