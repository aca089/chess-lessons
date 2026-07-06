import 'fake-indexeddb/auto'
import { Chess } from 'chess.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDatabase, type ChessLeakDatabase } from '../lib/db/schema'
import {
  getAnalysisState,
  getMoveEvalsForGame,
  upsertGames,
  setAnalysisStatus,
  putMoveEvals,
} from '../lib/db'
import type { GameRecord, MoveEval } from '../lib/db/types'
import type { Engine, EvaluationResult } from './index'
import { AnalysisPipeline, detectSwings, START_FEN } from './pipeline'
import type { PositionEval } from '../lib/diagnosis/winprob'

function makeGame(id: string, moveCount: number, overrides: Partial<GameRecord> = {}): GameRecord {
  const moves = Array.from({ length: moveCount }, (_, i) => ({
    san: `move${i + 1}`,
    fenAfter: `fen-${id}-${i + 1}`,
  }))
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'B01',
    endTime: 1000,
    white: { username: 'alice', rating: 1200, result: 'win' },
    black: { username: 'bob', rating: 1180, result: 'checkmated' },
    termination: 'alice won by checkmate',
    moves,
    ...overrides,
  }
}

/** A fake Engine that always returns a fixed/scripted eval, tracking calls made to it. */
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

let db: ChessLeakDatabase

beforeEach(async () => {
  db = createDatabase(`test-pipeline-${Math.random()}`)
  await db.open()
})

describe('detectSwings', () => {
  function evals(cps: number[]): Map<number, PositionEval> {
    const m = new Map<number, PositionEval>()
    cps.forEach((cp, i) => m.set(i + 1, { cp }))
    return m
  }

  it('flags no swings on a flat eval sequence', () => {
    const flagged = detectSwings(evals([0, 5, -5, 3]), 3)
    expect(flagged).toEqual([])
  })

  it('flags a ply with a winP drop >= 10', () => {
    // ply 2: before cp=0 (winP 50 for mover), after cp=900 for opponent
    // (winP for opponent very high => mover's true winP crashes) -> big drop.
    const flagged = detectSwings(evals([0, 0, 900, 900]), 3)
    expect(flagged).toContain(2)
  })

  it('does not flag drops below the threshold', () => {
    // Perspective flips each ply; a roughly steady position mirrors to ~ -cp
    // each time (100 -> ~-100 -> ~100 -> ~-100), i.e. no one is losing ground.
    const flagged = detectSwings(evals([100, -95, 90, -85]), 3)
    expect(flagged).toEqual([])
  })

  it('respects a custom threshold', () => {
    // A small, genuine drop for the mover (before: even at 0; after: opponent
    // is slightly better at +50 instead of the mirrored -0) that a lowered
    // threshold catches but the default (10) would not.
    const flagged = detectSwings(evals([0, 50]), 1, 1)
    expect(flagged).toEqual([1])
    expect(detectSwings(evals([0, 50]), 1)).toEqual([])
  })
})

describe('AnalysisPipeline', () => {
  it('runs shallow pass for every ply, then deep pass only for flagged plies + predecessor', async () => {
    const game = makeGame('g1', 4)
    await upsertGames(db, [game])

    // Script: even position through ply 2, then a blunder on ply 2 (the move
    // from fen-g1-1 to fen-g1-2) hands the opponent a winning position that
    // the opponent then holds (mirrors back to even-for-mover on ply 4).
    // movetimeMs distinguishes shallow (80) vs deep (500).
    const shallowScores: Record<string, number> = {
      [START_FEN]: 0,
      'fen-g1-1': 0,
      'fen-g1-2': 900,
      'fen-g1-3': -900,
      'fen-g1-4': 900,
    }
    const engine = new FakeEngine((fen, movetimeMs) => {
      const cp = shallowScores[fen] ?? 0
      return { cp, bestLine: [], depth: movetimeMs === 500 ? 20 : 8 }
    })

    const pipeline = new AnalysisPipeline(db, engine as unknown as Engine)
    const onGameComplete = vi.fn()
    const onShallowDone = vi.fn()
    await pipeline.analyzeAll({ onGameComplete, onShallowDone })

    expect(onShallowDone).toHaveBeenCalledWith('g1')
    expect(onGameComplete).toHaveBeenCalledTimes(1)
    expect(onGameComplete.mock.calls[0]?.[0]).toMatchObject({ gameId: 'g1', completed: 1, total: 1 })

    const state = await getAnalysisState(db, 'g1')
    expect(state?.status).toBe('done')

    const evalRows = await getMoveEvalsForGame(db, 'g1')
    const shallowRows = evalRows.filter((e) => e.pass === 'shallow')
    // ply 1 and 2 get promoted to 'deep' below; 3, 4 and the extra post-final-move
    // eval (ply 5, the game has 4 moves) stay shallow-only.
    expect(shallowRows.map((e) => e.ply).sort((a, b) => a - b)).toEqual([3, 4, 5])

    const deepRows = evalRows.filter((e) => e.pass === 'deep')
    // ply 2 flagged (drop between ply2's before/after) + predecessor ply 1
    expect(deepRows.map((e) => e.ply).sort((a, b) => a - b)).toEqual([1, 2])
  })

  it('a game ending in checkmate completes without ever asking the engine to search the terminal (mated) position', async () => {
    // Regression test (orchestrator-directed fix, post-T034): the shallow pass evaluates one
    // extra position *after* the final move so the last move can be graded. When the game ends
    // in checkmate (extremely common in real chess.com games), that final position has zero
    // legal moves; Stockfish would reply `bestmove (none)`, which stockfishWorker.ts's
    // completeCurrentSearch() treats as an EngineCrashError -- surfacing as "the chess engine
    // crashed" for every checkmated game and identically on retry. Uses real, legal FENs (via
    // chess.js) rather than placeholder strings so the terminal-position detection actually
    // engages.
    const chess = new Chess()
    const sanMoves = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#']
    const moves = sanMoves.map((san) => {
      const result = chess.move(san)
      return { san: result.san, fenAfter: chess.fen() }
    })
    expect(chess.isCheckmate()).toBe(true)

    const game = makeGame('mate-game', moves.length, { moves })
    await upsertGames(db, [game])

    const engine = new FakeEngine((fen) => {
      // If the pipeline ever asks the engine to search the checkmated position itself, that is
      // exactly the bug: fail the test loudly instead of returning a plausible-looking value.
      if (fen === game.moves[game.moves.length - 1]?.fenAfter) {
        throw new Error('engine should never be asked to search a checkmated position')
      }
      return { cp: 0, bestLine: [], depth: 8 }
    })

    const pipeline = new AnalysisPipeline(db, engine as unknown as Engine)
    await pipeline.analyzeAll()

    const state = await getAnalysisState(db, 'mate-game')
    expect(state?.status).toBe('done')

    const evalRows = await getMoveEvalsForGame(db, 'mate-game')
    const terminalRow = evalRows.find((e) => e.ply === moves.length + 1)
    expect(terminalRow?.mate).toBe(0)
    expect(terminalRow?.cp).toBeUndefined()
  })

  it('processes games newest-first', async () => {
    const older = makeGame('old', 1, { endTime: 100 })
    const newer = makeGame('new', 1, { endTime: 200 })
    await upsertGames(db, [older, newer])

    const engine = new FakeEngine(() => ({ cp: 0, bestLine: [], depth: 5 }))
    const pipeline = new AnalysisPipeline(db, engine as unknown as Engine)
    const order: string[] = []
    await pipeline.analyzeAll({ onGameComplete: (p) => order.push(p.gameId) })

    expect(order).toEqual(['new', 'old'])
  })

  it('skips games already marked done', async () => {
    const game = makeGame('done-game', 1)
    await upsertGames(db, [game])
    await setAnalysisStatus(db, 'done-game', 'done')

    const engine = new FakeEngine(() => ({ cp: 0, bestLine: [], depth: 5 }))
    const pipeline = new AnalysisPipeline(db, engine as unknown as Engine)
    await pipeline.analyzeAll()

    expect(engine.calls.length).toBe(0)
  })

  it('resumes a game stuck in shallow-done without re-running the shallow pass', async () => {
    const game = makeGame('resume-game', 2)
    await upsertGames(db, [game])
    await setAnalysisStatus(db, 'resume-game', 'shallow-done')
    const preExisting: MoveEval[] = [
      { gameId: 'resume-game', ply: 1, pass: 'shallow', cp: 0, bestLine: [], depth: 8 },
      { gameId: 'resume-game', ply: 2, pass: 'shallow', cp: 0, bestLine: [], depth: 8 },
    ]
    await putMoveEvals(db, preExisting)

    const engine = new FakeEngine(() => ({ cp: 0, bestLine: [], depth: 5 }))
    const pipeline = new AnalysisPipeline(db, engine as unknown as Engine)
    await pipeline.analyzeAll()

    // Shallow pass already had rows for both plies; engine should not have
    // been asked to re-evaluate them (no swing => no deep calls either).
    expect(engine.calls.length).toBe(0)
    const state = await getAnalysisState(db, 'resume-game')
    expect(state?.status).toBe('done')
  })

  it('pause() stops the run so the current game is left mid-pass, resumable later', async () => {
    const g1 = makeGame('p1', 2, { endTime: 200 })
    const g2 = makeGame('p2', 2, { endTime: 100 })
    await upsertGames(db, [g1, g2])

    let callCount = 0
    const pipeline: { instance?: AnalysisPipeline } = {}
    const engine = new FakeEngine(() => {
      callCount++
      // Pause right after the first engine call resolves, simulating "leaving foreground".
      if (callCount === 1) pipeline.instance?.pause()
      return { cp: 0, bestLine: [], depth: 5 }
    })

    pipeline.instance = new AnalysisPipeline(db, engine as unknown as Engine)
    await pipeline.instance.analyzeAll()

    const state1 = await getAnalysisState(db, 'p1')
    // g1 (newest) should not have reached 'done' since we paused after its first ply eval.
    expect(state1?.status).not.toBe('done')

    const evalRows = await getMoveEvalsForGame(db, 'p1')
    expect(evalRows.length).toBe(1)

    // Resuming continues from where analysisState left off.
    pipeline.instance.resume()
    await pipeline.instance.analyzeAll()
    const state1After = await getAnalysisState(db, 'p1')
    expect(state1After?.status).toBe('done')
    const state2After = await getAnalysisState(db, 'p2')
    expect(state2After?.status).toBe('done')
  })

  // These watchdog tests pass a small real `watchdogMs` override into the constructor and run
  // entirely under real timers, rather than faking global timers — fake-indexeddb's transactions
  // rely on real timer/microtask scheduling internally and hang indefinitely under
  // vi.useFakeTimers(), so a real (but short) watchdog window is the more robust test strategy.
  const TEST_WATCHDOG_MS = 100

  it('fires onStall if no evaluation completes within the watchdog window while running', async () => {
    await upsertGames(db, [makeGame('stall-1', 3)])

    // Engine that never resolves — simulates a hung evaluate() promise (T034's browser race).
    const engine = {
      calls: [] as { fen: string }[],
      async evaluate(fen: string) {
        this.calls.push({ fen })
        return new Promise(() => {
          // never settles
        })
      },
      dispose() {},
    }

    const pipeline = new AnalysisPipeline(db, engine as unknown as Engine, TEST_WATCHDOG_MS)
    const onStall = vi.fn()
    // Deliberately not awaited: the underlying engine.evaluate() call never settles, so this
    // promise never resolves/rejects either — that's the exact hang this task fixes around, not
    // something this test needs to wait out. Swallow any eventual rejection so it doesn't surface
    // as an unhandled rejection after the test finishes.
    void pipeline.analyzeAll({ onStall }).catch(() => {})

    await vi.waitFor(() => expect(onStall).toHaveBeenCalledTimes(1))
    expect(pipeline.isStalled).toBe(true)
    expect(engine.calls.length).toBeGreaterThan(0)

    pipeline.stop()
  })

  it('does not fire onStall as long as evaluations keep completing (heartbeat resets the timer)', async () => {
    const games = Array.from({ length: 3 }, (_, i) => makeGame(`hb-${i}`, 2, { endTime: 100 + i }))
    await upsertGames(db, games)

    const engine = new FakeEngine(() => ({ cp: 0, bestLine: [], depth: 5 }))
    const pipeline = new AnalysisPipeline(db, engine as unknown as Engine, TEST_WATCHDOG_MS)
    const onStall = vi.fn()

    // Each engine call resolves immediately, so the whole run finishes well under the watchdog
    // window in wall-clock time — proving the watchdog never fires for a healthy run.
    await pipeline.analyzeAll({ onStall })

    expect(onStall).not.toHaveBeenCalled()
    expect(pipeline.isStalled).toBe(false)
  })

  it('pause() does not count as a stall even past the watchdog threshold', async () => {
    await upsertGames(db, [makeGame('pause-stall', 3)])

    let resolveFirst: (() => void) | undefined
    const engine = {
      calls: 0,
      async evaluate() {
        this.calls++
        if (this.calls === 1) {
          await new Promise<void>((resolve) => {
            resolveFirst = resolve
          })
        }
        return { cp: 0, bestLine: [], depth: 5 }
      },
      dispose() {},
    }

    const pipeline = new AnalysisPipeline(db, engine as unknown as Engine, TEST_WATCHDOG_MS)
    const onStall = vi.fn()
    const runPromise = pipeline.analyzeAll({ onStall })
    await vi.waitFor(() => expect(engine.calls).toBeGreaterThan(0))

    pipeline.pause()
    // Wait comfortably past the watchdog window using real time — pause() clears the pending
    // watchdog timer entirely, so no amount of real elapsed time should cause a stall.
    await new Promise((resolve) => setTimeout(resolve, TEST_WATCHDOG_MS * 3))

    expect(onStall).not.toHaveBeenCalled()
    expect(pipeline.isStalled).toBe(false)

    resolveFirst?.()
    await runPromise
  })
})
