// Stockfish worker wrapper + analysis pipeline.
// No React imports in this module (see AGENTS.md conventions).
// UCI plumbing stays inside this module; nothing outside src/engine speaks UCI.
//
// Public contract (docs/ARCHITECTURE.md "Engine worker contract"):
//   evaluate(fen, opts) => { cp, mate?, bestLine, depth }
// Scores are normalized to the perspective of the side to move in `fen` (see
// normalizeToSideToMove in uciProtocol.ts for why no sign flip is needed given how this module
// issues `position fen` immediately before every `go`).
//
// T008 (two-pass analysis pipeline) builds on top of this file's Engine/createEngine API.
import { normalizeToSideToMove, uciLineToSan } from './uciProtocol'
import { StockfishWorkerManager, type EvaluateOptions } from './stockfishWorker'
import { selectStockfishBuild } from './stockfishAssets'
import { EngineDisposedError } from './errors'

export type { EvaluateOptions } from './stockfishWorker'
export { EngineCrashError, EngineTimeoutError, EngineDisposedError } from './errors'

export interface EvaluationResult {
  /** Centipawn score from the perspective of the side to move in the evaluated FEN. Absent if mate. */
  cp?: number
  /** Mate in N plies from the perspective of the side to move; positive = they deliver mate. */
  mate?: number
  /** Best line found, converted to SAN, starting from the evaluated position. */
  bestLine: string[]
  /** Search depth actually reached. */
  depth: number
}

/** Promise-based engine API. One instance owns one Worker; concurrent evaluate() calls are queued. */
export class Engine {
  private manager: StockfishWorkerManager
  private disposed = false

  constructor() {
    this.manager = new StockfishWorkerManager(selectStockfishBuild())
  }

  /** Whether this engine instance is running the multi-threaded build (requires crossOriginIsolated). */
  get threaded(): boolean {
    return this.manager.threaded
  }

  /** Explicitly boot the worker and complete the UCI handshake. Optional — evaluate() does this lazily. */
  async init(): Promise<void> {
    await this.manager.init()
  }

  /**
   * Evaluate a single position. `opts.depth` takes precedence over `opts.movetimeMs` if both given;
   * defaults to a 100ms movetime search if neither is given.
   */
  async evaluate(fen: string, opts: EvaluateOptions = {}): Promise<EvaluationResult> {
    if (this.disposed) {
      throw new EngineDisposedError()
    }
    const result = await this.manager.search(fen, opts)
    const normalized = normalizeToSideToMove(fen, { cp: result.cp, mate: result.mate })
    const bestLine = uciLineToSan(fen, result.pv)

    const evaluation: EvaluationResult = {
      bestLine,
      depth: result.depth,
      ...(normalized.cp !== undefined ? { cp: normalized.cp } : {}),
      ...(normalized.mate !== undefined ? { mate: normalized.mate } : {}),
    }
    return evaluation
  }

  /** Cleanly terminates the worker. Safe to call multiple times; no leaked workers after this resolves. */
  dispose(): void {
    this.disposed = true
    this.manager.dispose()
  }
}

/** Convenience factory, matching the promise-based API style used elsewhere in the app. */
export function createEngine(): Engine {
  return new Engine()
}
