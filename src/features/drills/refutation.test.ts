import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from '../../lib/db/schema'
import { getDrillCards, putDrillCard } from '../../lib/db'
import type { DrillCard } from '../../lib/db/types'
import type { Engine, EvaluationResult } from '../../engine'
import { computeRefutation, getOrComputeRefutation } from './refutation'

/** Same FakeEngine pattern as src/engine/pipeline.test.ts. */
class FakeEngine {
  calls: { fen: string; movetimeMs?: number }[] = []
  private script: (fen: string, movetimeMs?: number) => EvaluationResult

  constructor(script: (fen: string, movetimeMs?: number) => EvaluationResult) {
    this.script = script
  }

  async evaluate(fen: string, opts: { movetimeMs?: number } = {}): Promise<EvaluationResult> {
    this.calls.push({ fen, movetimeMs: opts.movetimeMs })
    return this.script(fen, opts.movetimeMs)
  }

  dispose(): void {}
}

function makeCard(id: string, overrides: Partial<DrillCard> = {}): DrillCard {
  return {
    id,
    username: 'alice',
    fen: '4k3/8/8/8/8/8/2n5/R3K3 w - - 0 1',
    sideToMove: 'w',
    solutionLine: ['Kd2'],
    userMove: 'Kd2',
    gameId: 'game-1',
    playedAt: 1000,
    srs: { interval: 0, ease: 2.5, dueAt: 0, reps: 0 },
    ...overrides,
  }
}

describe('computeRefutation', () => {
  it('evaluates the position right after the user move and returns the best line + eval', async () => {
    const engine = new FakeEngine(() => ({ cp: -400, bestLine: ['Nb4'], depth: 10 }))
    const card = makeCard('c1')
    const refutation = await computeRefutation(engine as unknown as Engine, card)
    expect(refutation).toEqual({ line: ['Nb4'], evalAfter: { cp: -400 } })
    expect(engine.calls).toHaveLength(1)
    // The evaluated FEN should be the position after Kd2, not the card's own fen.
    expect(engine.calls[0]?.fen).not.toBe(card.fen)
  })

  it('returns undefined when userMove does not parse against fen', async () => {
    const engine = new FakeEngine(() => ({ cp: 0, bestLine: [], depth: 5 }))
    const card = makeCard('c2', { userMove: 'Zz9' })
    const refutation = await computeRefutation(engine as unknown as Engine, card)
    expect(refutation).toBeUndefined()
    expect(engine.calls).toHaveLength(0)
  })

  it('short-circuits a checkmate position instead of asking the engine to search it', async () => {
    // Fool's mate: after 1.f3 e5 2.g4?? Qh4# — the position right after g4
    // then Qh4# would be checkmate, so use a card whose userMove leads directly there.
    const engine = new FakeEngine(() => {
      throw new Error('should not be called for a checkmated position')
    })
    const card = makeCard('c3', {
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
      userMove: 'Qh4#',
    })
    const refutation = await computeRefutation(engine as unknown as Engine, card)
    expect(refutation).toEqual({ line: [], evalAfter: { mate: 0 } })
    expect(engine.calls).toHaveLength(0)
  })
})

describe('getOrComputeRefutation', () => {
  let db: ChessLeakDatabase

  beforeEach(async () => {
    db = createDatabase(`test-refutation-${Math.random()}`)
    await db.open()
  })

  it('computes and persists the refutation on first call', async () => {
    const engine = new FakeEngine(() => ({ cp: -300, bestLine: ['Nb4'], depth: 10 }))
    const card = makeCard('c1')
    await putDrillCard(db, card)

    const refutation = await getOrComputeRefutation(db, engine as unknown as Engine, 'alice', 'c1')
    expect(refutation).toEqual({ line: ['Nb4'], evalAfter: { cp: -300 } })

    const [persisted] = await getDrillCards(db, 'alice')
    expect(persisted?.refutation).toEqual({ line: ['Nb4'], evalAfter: { cp: -300 } })
  })

  it('reuses the cached refutation without calling the engine again', async () => {
    const engine = new FakeEngine(() => ({ cp: -300, bestLine: ['Nb4'], depth: 10 }))
    const card = makeCard('c1', { refutation: { line: ['Qxb2'], evalAfter: { cp: -900 } } })
    await putDrillCard(db, card)

    const refutation = await getOrComputeRefutation(db, engine as unknown as Engine, 'alice', 'c1')
    expect(refutation).toEqual({ line: ['Qxb2'], evalAfter: { cp: -900 } })
    expect(engine.calls).toHaveLength(0)
  })

  it('returns undefined for an unknown card id', async () => {
    const engine = new FakeEngine(() => ({ cp: 0, bestLine: [], depth: 5 }))
    const refutation = await getOrComputeRefutation(db, engine as unknown as Engine, 'alice', 'missing')
    expect(refutation).toBeUndefined()
  })
})
