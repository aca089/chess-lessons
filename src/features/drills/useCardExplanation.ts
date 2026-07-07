// Drives the "Why this works" / "Why your move doesn't work" panels for a
// completed card: computes the best-line explanation synchronously (pure,
// cheap), and — only when the card was actually failed — lazily computes
// (and caches) the refutation of the user's original move via the engine,
// then the "why it fails" explanation. UI-lifecycle glue (mirrors
// useDrillSession.ts's pattern), no diagnosis/db internals invented here.
import { Chess } from 'chess.js'
import { useEffect, useRef, useState } from 'react'
import type { ChessLeakDatabase } from '../../lib/db/schema'
import type { DrillCard } from '../../lib/db/types'
import { classifyMotif } from '../../lib/diagnosis/motifs'
import { explainBest, explainUserMove, type Explanation } from '../../lib/drills/explain'
import type { Engine } from '../../engine'
import { getOrComputeRefutation } from './refutation'

export interface CardExplanationState {
  /** Undefined until `enabled` and a card are both present. */
  best: Explanation | undefined
  /** Undefined until the refutation has been computed (only requested for a failed card). */
  worst: Explanation | undefined
  /** The position `worst`'s line starts from (right after the user's original move) — undefined until `worst` is. */
  worstStartFen: string | undefined
  /** True while the on-demand engine refutation lookup is in flight. */
  loadingWorst: boolean
}

/** Factory for a fresh engine instance, injectable for tests (defaults to the real `createEngine`). */
export type EngineFactory = () => Engine

/**
 * `enabled` gates everything (best-line explanation included) so the panel
 * — and any engine work behind it — only activates once a card is actually
 * complete (solved or revealed), never speculatively mid-solve.
 */
export function useCardExplanation(
  db: ChessLeakDatabase,
  username: string,
  card: DrillCard | undefined,
  enabled: boolean,
  failed: boolean,
  engineFactory: EngineFactory,
): CardExplanationState {
  const best = enabled && card ? explainBest(card.fen, card.solutionLine, classifyMotif(card.fen, card.solutionLine)) : undefined

  const [worst, setWorst] = useState<Explanation | undefined>(undefined)
  const [worstStartFen, setWorstStartFen] = useState<string | undefined>(undefined)
  const [loadingWorst, setLoadingWorst] = useState(false)
  const engineRef = useRef<Engine | undefined>(undefined)

  const cardId = card?.id

  useEffect(() => {
    setWorst(undefined)
    setWorstStartFen(undefined)
    if (!enabled || !failed || !card) return
    const activeCard = card

    let disposed = false
    setLoadingWorst(true)

    async function load() {
      const engine = engineRef.current ?? engineFactory()
      engineRef.current = engine
      const refutation = await getOrComputeRefutation(db, engine, username, activeCard.id)
      if (disposed) return
      setLoadingWorst(false)
      if (!refutation) return
      setWorst(explainUserMove(activeCard.fen, activeCard.userMove, refutation.line, refutation.evalAfter))
      try {
        const afterUserMove = new Chess(activeCard.fen)
        afterUserMove.move(activeCard.userMove)
        setWorstStartFen(afterUserMove.fen())
      } catch {
        setWorstStartFen(activeCard.fen)
      }
    }

    void load()
    return () => {
      disposed = true
    }
    // Only re-run when the card identity, enabled, or fail state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, enabled, failed])

  useEffect(() => {
    return () => {
      engineRef.current?.dispose()
    }
  }, [])

  return { best, worst, worstStartFen, loadingWorst }
}
