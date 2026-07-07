// Computes (and caches) the engine's refutation of a drill card's original
// user move — the "why your move doesn't work" data source for T038's
// explanation panels. Not pure (touches the engine/DB), same "wiring layer"
// pattern as useDrillSession.ts; no UCI/engine-internals here, only the
// public evaluate() contract per docs/ARCHITECTURE.md.
import { Chess } from 'chess.js'
import type { ChessLeakDatabase } from '../../lib/db/schema'
import { getDrillCards, putDrillCard } from '../../lib/db'
import type { DrillCard, RefutationCache } from '../../lib/db/types'
import type { Engine, EvaluationResult } from '../../engine'
import { DEEP_MOVETIME_MS } from '../../engine/config'

/**
 * Evaluates a position, short-circuiting terminal (checkmate/stalemate/
 * insufficient-material) positions instead of asking the engine to search
 * them — the same defensive check `pipeline.ts`'s `evaluateTerminalOrSearch`
 * uses (see implementation-notes.md's checkmate-crash post-mortem), kept as
 * its own small copy here since that function isn't exported and this
 * module's `## Files` scope doesn't include `src/engine/pipeline.ts`.
 */
async function evaluateOrTerminal(engine: Engine, fen: string): Promise<EvaluationResult> {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return engine.evaluate(fen, { movetimeMs: DEEP_MOVETIME_MS })
  }
  if (chess.isCheckmate()) {
    return { mate: 0, bestLine: [], depth: 0 }
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) {
    return { cp: 0, bestLine: [], depth: 0 }
  }
  return engine.evaluate(fen, { movetimeMs: DEEP_MOVETIME_MS })
}

/**
 * Computes the refutation of `card.userMove` from `card.fen`: the engine's
 * best line from the position right after the user's original mistake, plus
 * the eval once that line is fully played out. Returns `undefined` if
 * `userMove` doesn't parse against `card.fen` (shouldn't happen for a real
 * card, but conservative rather than throwing into the UI).
 */
export async function computeRefutation(
  engine: Engine,
  card: Pick<DrillCard, 'fen' | 'userMove'>,
): Promise<RefutationCache | undefined> {
  let afterUserMove: Chess
  try {
    afterUserMove = new Chess(card.fen)
    afterUserMove.move(card.userMove)
  } catch {
    return undefined
  }

  const result = await evaluateOrTerminal(engine, afterUserMove.fen())
  return {
    line: result.bestLine,
    evalAfter: {
      ...(result.cp !== undefined ? { cp: result.cp } : {}),
      ...(result.mate !== undefined ? { mate: result.mate } : {}),
    },
  }
}

/**
 * Gets a card's refutation, computing it once via the engine and persisting
 * it on the card if not already cached (this task's AC: "computed on demand
 * via the engine and cached on the card"). Re-reads the card from the DB
 * first in case it changed since the caller's own copy was loaded.
 */
export async function getOrComputeRefutation(
  db: ChessLeakDatabase,
  engine: Engine,
  username: string,
  cardId: string,
): Promise<RefutationCache | undefined> {
  const cards = await getDrillCards(db, username)
  const card = cards.find((c) => c.id === cardId)
  if (!card) return undefined
  if (card.refutation) return card.refutation

  const refutation = await computeRefutation(engine, card)
  if (!refutation) return undefined

  await putDrillCard(db, { ...card, refutation })
  return refutation
}
