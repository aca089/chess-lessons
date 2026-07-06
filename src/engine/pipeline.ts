// Two-pass analysis pipeline (ADR-0003, docs/ARCHITECTURE.md "Analysis pipeline").
// No React imports in this module (see AGENTS.md conventions).
//
// analyzeAll() drives shallow-sweep -> swing-flagging -> deep-check across every
// stored game, persisting evals as it goes so the pipeline is resumable from
// `analysisState` after a worker crash or tab close. Nothing outside src/engine
// speaks UCI; this module only talks to the Engine's promise API (index.ts) and
// the db accessors in src/lib/db.

import { Chess } from 'chess.js'
import type { Engine, EvaluationResult } from './index'
import { DEEP_MOVETIME_MS, SHALLOW_MOVETIME_MS } from './config'
import { winPDrop, SWING_FLAG_THRESHOLD, type PositionEval } from '../lib/diagnosis/winprob'
import type { ChessLeakDatabase, GameRecord, MoveEval } from '../lib/db'
import {
  getAllGameIds,
  getGame,
  getAnalysisState,
  setAnalysisStatus,
  putMoveEvals,
  getMoveEvalsForGame,
} from '../lib/db'

/** Standard chess starting position — every game's ply-1 fenBefore. */
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/**
 * Stall watchdog threshold (T034 AC): if no single position evaluation completes for this long
 * while the pipeline believes it is running (not paused, not stopped), something is wrong at a
 * layer the pipeline itself can't detect from the outside (e.g. a hung engine promise) — an
 * indefinite "Estimating…" must be structurally unreachable, so the pipeline surfaces a stall
 * instead of silently doing nothing forever.
 */
export const STALL_WATCHDOG_MS = 60_000

export interface GameProgress {
  gameId: string
  /** Games completed so far (this game included once it finishes), 1-based. */
  completed: number
  total: number
  /** Running average seconds/game across games completed in this run, basis for T009's ETA. */
  avgSecondsPerGame: number
}

export interface AnalyzeAllCallbacks {
  /** Fired once a game finishes its full pipeline (shallow, flag, deep) and is marked 'done'. */
  onGameComplete?: (progress: GameProgress) => void
  /** Fired once a game's shallow pass persists and is marked 'shallow-done'. */
  onShallowDone?: (gameId: string) => void
  /** Fired after every single position evaluation persists — the watchdog's heartbeat signal. */
  onEvalProgress?: () => void
  /**
   * Fired when STALL_WATCHDOG_MS elapses with no onEvalProgress heartbeat while the pipeline is
   * running (not paused/stopped). The pipeline does not stop itself on a stall — the caller
   * decides what "visible error state with a retry action" means for the UI; calling
   * `analyzeAll()` again resumes from persisted `analysisState` either way.
   */
  onStall?: () => void
}

/** fenBefore for ply N is fenAfter of ply N-1 (or the start position for ply 1). */
function fenBeforePly(game: GameRecord, plyIndex: number): string {
  if (plyIndex === 0) return START_FEN
  const prevMove = game.moves[plyIndex - 1]
  if (!prevMove) return START_FEN
  return prevMove.fenAfter
}

function toPositionEval(evaluation: Pick<EvaluationResult, 'cp' | 'mate'>): PositionEval {
  return { ...(evaluation.cp !== undefined ? { cp: evaluation.cp } : {}), ...(evaluation.mate !== undefined ? { mate: evaluation.mate } : {}) }
}

/**
 * Evaluate a position, short-circuiting the engine call entirely when the position has no legal
 * moves (checkmate or stalemate).
 *
 * Every game's shallow pass evaluates one extra position *after* the final played move (see
 * runShallowPass's doc comment) so the last move can be graded. For a game that ends in checkmate
 * — extremely common in real games, since "won by checkmate" is one of chess.com's most frequent
 * terminations — that final position is a checkmated king with zero legal moves. Asking Stockfish
 * to search it produces `bestmove (none)`, which stockfishWorker.ts's completeCurrentSearch()
 * (correctly, for an actual mid-game stall) treats as an EngineCrashError: "Engine returned no
 * usable search result". That surfaced as a visible, misleading "the chess engine crashed" error
 * for every checkmated game, immediately and identically on retry (analysisState never advances
 * past the game whose terminal ply triggers this). A stalemated position (also zero legal moves,
 * but not currently produced by any fixture/pipeline path here) would hit the identical failure
 * mode, so both are handled the same way defensively.
 *
 * Fix: detect a terminal (no-legal-move) position via chess.js *before* calling the engine, and
 * substitute a fixed, well-defined evaluation instead of ever asking Stockfish to search it —
 * checkmate saturates to a mate score for the side being mated (winPFromEval treats mate<=0 as a
 * 0% win probability for the side to move, matching "this player is mated"); stalemate is a dead
 * draw (cp 0). No bestLine exists for a position with no moves, so it is empty; depth is 0 since no
 * search occurred.
 *
 * FEN parsing is deliberately best-effort: an unparseable FEN (e.g. a non-chess placeholder string
 * in a unit test's fixture data) is treated as "not a terminal position" and falls through to the
 * engine unchanged, rather than throwing — this helper must never be the thing that turns a
 * malformed-but-otherwise-harmless input into a new failure mode.
 */
function evaluateTerminalOrSearch(
  engine: Engine,
  fen: string,
  movetimeMs: number,
): Promise<EvaluationResult> {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return engine.evaluate(fen, { movetimeMs })
  }
  if (chess.isCheckmate()) {
    // Side to move in `fen` has been checkmated: 0% win probability for them, no search needed.
    return Promise.resolve({ mate: 0, bestLine: [], depth: 0 })
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) {
    // No legal moves (stalemate) or no legal mate possible (insufficient material): dead draw.
    return Promise.resolve({ cp: 0, bestLine: [], depth: 0 })
  }
  return engine.evaluate(fen, { movetimeMs })
}

/**
 * Runs the shallow sweep for one game: evaluate the position before every
 * ply, plus one extra position after the final move (stored at ply
 * `game.moves.length + 1`), persisted as 'shallow' evals. That extra eval is
 * what lets `extractErrorEvents` grade the last move of the game — without it
 * the final ply's "after" eval never exists and the last move is permanently
 * ungradable (M1 re-review N2 / first review minor 2). Resumable at ply
 * granularity — evals already written are not re-evaluated (checked via
 * existing rows for this game).
 */
async function runShallowPass(
  db: ChessLeakDatabase,
  engine: Engine,
  game: GameRecord,
  shouldContinue: () => boolean,
  onEvalProgress?: () => void,
): Promise<void> {
  const existing = await getMoveEvalsForGame(db, game.id)
  const alreadyEvaluated = new Set(existing.map((e) => e.ply))

  // Plies 1..N (position before each played move) plus one extra "ply" N+1
  // for the position after the final move — same fenBeforePly helper, since
  // fenBeforePly(game, N) is exactly fenAfter of the Nth (last) move.
  const totalSlots = game.moves.length + 1
  for (let i = 0; i < totalSlots; i++) {
    if (!shouldContinue()) return
    const ply = i + 1
    if (alreadyEvaluated.has(ply)) continue

    const fen = fenBeforePly(game, i)
    const result = await evaluateTerminalOrSearch(engine, fen, SHALLOW_MOVETIME_MS)
    const evalRow: MoveEval = {
      gameId: game.id,
      ply,
      pass: 'shallow',
      bestLine: result.bestLine,
      depth: result.depth,
      ...(result.cp !== undefined ? { cp: result.cp } : {}),
      ...(result.mate !== undefined ? { mate: result.mate } : {}),
    }
    await putMoveEvals(db, [evalRow])
    onEvalProgress?.()
  }
}

/**
 * Detects plies whose winP drop (mover's perspective) is >= the swing
 * threshold, given the shallow evals for a game (indexed 1..n by ply, eval is
 * "before this ply's move" i.e. the position fenBeforePly evaluates).
 *
 * Exported for unit testing against fixture eval sequences (task requirement).
 */
export function detectSwings(
  evalsByPly: Map<number, PositionEval>,
  totalPlies: number,
  threshold: number = SWING_FLAG_THRESHOLD,
): number[] {
  const flagged: number[] = []
  for (let ply = 1; ply <= totalPlies; ply++) {
    const before = evalsByPly.get(ply)
    const after = evalsByPly.get(ply + 1)
    if (!before || !after) continue
    const drop = winPDrop(before, after)
    if (drop >= threshold) flagged.push(ply)
  }
  return flagged
}

/**
 * Deep-checks flagged plies and their predecessor (the position before the
 * flagged ply, to capture the refutation/best line the player missed per
 * ADR-0003). Predecessor plies are deduped against the flagged set itself.
 */
async function runDeepPass(
  db: ChessLeakDatabase,
  engine: Engine,
  game: GameRecord,
  flaggedPlies: number[],
  shouldContinue: () => boolean,
  onEvalProgress?: () => void,
): Promise<void> {
  const existing = await getMoveEvalsForGame(db, game.id)
  const deepAlready = new Set(existing.filter((e) => e.pass === 'deep').map((e) => e.ply))

  const toDeepen = new Set<number>()
  for (const ply of flaggedPlies) {
    toDeepen.add(ply)
    if (ply - 1 >= 1) toDeepen.add(ply - 1)
  }

  for (const ply of [...toDeepen].sort((a, b) => a - b)) {
    if (!shouldContinue()) return
    if (deepAlready.has(ply)) continue
    if (ply < 1 || ply > game.moves.length) continue

    const fen = fenBeforePly(game, ply - 1)
    const result = await evaluateTerminalOrSearch(engine, fen, DEEP_MOVETIME_MS)
    const evalRow: MoveEval = {
      gameId: game.id,
      ply,
      pass: 'deep',
      bestLine: result.bestLine,
      depth: result.depth,
      ...(result.cp !== undefined ? { cp: result.cp } : {}),
      ...(result.mate !== undefined ? { mate: result.mate } : {}),
    }
    await putMoveEvals(db, [evalRow])
    onEvalProgress?.()
  }
}

/** Runs the full shallow -> flag -> deep pipeline for one game, resuming from analysisState. */
async function analyzeOneGame(
  db: ChessLeakDatabase,
  engine: Engine,
  game: GameRecord,
  shouldContinue: () => boolean,
  onShallowDone?: (gameId: string) => void,
  onEvalProgress?: () => void,
): Promise<void> {
  const state = await getAnalysisState(db, game.id)
  const status = state?.status ?? 'pending'

  if (status === 'pending') {
    await runShallowPass(db, engine, game, shouldContinue, onEvalProgress)
    if (!shouldContinue()) return
    await setAnalysisStatus(db, game.id, 'shallow-done')
    onShallowDone?.(game.id)
  }

  if (!shouldContinue()) return

  const evals = await getMoveEvalsForGame(db, game.id)
  const evalsByPly = new Map<number, PositionEval>()
  for (const e of evals) {
    evalsByPly.set(e.ply, toPositionEval(e))
  }
  const flagged = detectSwings(evalsByPly, game.moves.length)

  await runDeepPass(db, engine, game, flagged, shouldContinue, onEvalProgress)
  if (!shouldContinue()) return

  await setAnalysisStatus(db, game.id, 'done')
}

/**
 * Resumable batch pipeline controller. Processes every stored game newest-first
 * (per ARCHITECTURE.md "Order games newest-first"), skipping games already
 * marked 'done'. Pause/resume: call `pause()` to stop after the current game's
 * in-flight pass finishes its current ply write; `resume()` (or a fresh
 * `analyzeAll` call) continues from `analysisState`. Killing the process
 * entirely loses at most the current game's in-flight pass, since evals persist
 * per-ply and `analysisState` only advances after a pass fully completes.
 */
export class AnalysisPipeline {
  private db: ChessLeakDatabase
  private engine: Engine
  private watchdogMs: number
  private paused = false
  private stopped = false
  private stalled = false
  private running: Promise<void> | null = null
  private watchdogHandle: ReturnType<typeof setTimeout> | null = null

  /**
   * `watchdogMs` overrides STALL_WATCHDOG_MS — exposed for tests so they can use a small real
   * value with real timers instead of faking global timers (fake-indexeddb's transactions rely on
   * real timer/microtask scheduling and hang under `vi.useFakeTimers()`).
   */
  constructor(db: ChessLeakDatabase, engine: Engine, watchdogMs: number = STALL_WATCHDOG_MS) {
    this.db = db
    this.engine = engine
    this.watchdogMs = watchdogMs
  }

  /** Pause after the current in-flight engine call resolves. Safe to call repeatedly. */
  pause(): void {
    this.paused = true
    this.clearWatchdog()
  }

  /** Clears a pause set by pause(). Does not restart a stopped pipeline — call analyzeAll() again. */
  resume(): void {
    this.paused = false
  }

  /** Permanently stops this pipeline instance (e.g. on dispose). */
  stop(): void {
    this.stopped = true
    this.clearWatchdog()
  }

  /** True once the stall watchdog has fired for the current run and neither paused() nor a fresh analyzeAll() has cleared it. */
  get isStalled(): boolean {
    return this.stalled
  }

  private shouldContinue = (): boolean => !this.paused && !this.stopped

  private clearWatchdog(): void {
    if (this.watchdogHandle !== null) {
      clearTimeout(this.watchdogHandle)
      this.watchdogHandle = null
    }
  }

  /**
   * (Re)arms the stall watchdog: if armWatchdog isn't called again (i.e. no eval progresses)
   * within watchdogMs, and the pipeline still believes it's running (not paused/stopped),
   * fire onStall. Called once at run start and again on every onEvalProgress heartbeat, so the
   * timer always measures "time since the last completed evaluation," not "time since run start."
   */
  private armWatchdog(onStall?: () => void): void {
    this.clearWatchdog()
    this.watchdogHandle = setTimeout(() => {
      this.watchdogHandle = null
      if (!this.shouldContinue()) return // paused/stopped is its own honest state, not a stall
      this.stalled = true
      onStall?.()
    }, this.watchdogMs)
  }

  /**
   * Runs the pipeline over every stored game not yet 'done', newest-first.
   * Safe to call again after pause() to resume from where it left off, or as the "retry" action
   * once a stall has been surfaced — a fresh call always clears `isStalled`.
   */
  async analyzeAll(callbacks: AnalyzeAllCallbacks = {}): Promise<void> {
    this.paused = false
    this.stalled = false
    this.running = this.run(callbacks)
    return this.running
  }

  private async run(callbacks: AnalyzeAllCallbacks): Promise<void> {
    const gameIds = await getAllGameIds(this.db)
    const games: GameRecord[] = []
    for (const id of gameIds) {
      const game = await getGame(this.db, id)
      if (game) games.push(game)
    }
    games.sort((a, b) => b.endTime - a.endTime)

    const total = games.length
    let completed = 0
    let totalElapsedMs = 0

    this.armWatchdog(callbacks.onStall)
    const onEvalProgress = (): void => {
      callbacks.onEvalProgress?.()
      this.armWatchdog(callbacks.onStall)
    }

    try {
      for (const game of games) {
        if (!this.shouldContinue()) return

        const state = await getAnalysisState(this.db, game.id)
        if (state?.status === 'done') {
          completed++
          continue
        }

        const start = Date.now()
        await analyzeOneGame(
          this.db,
          this.engine,
          game,
          this.shouldContinue,
          callbacks.onShallowDone,
          onEvalProgress,
        )
        if (!this.shouldContinue()) return

        const finalState = await getAnalysisState(this.db, game.id)
        if (finalState?.status === 'done') {
          totalElapsedMs += Date.now() - start
          completed++
          const avgSecondsPerGame = completed > 0 ? totalElapsedMs / completed / 1000 : 0
          callbacks.onGameComplete?.({ gameId: game.id, completed, total, avgSecondsPerGame })
        }
      }
    } finally {
      this.clearWatchdog()
    }
  }
}

/** Convenience factory matching the promise-based style used elsewhere in the app. */
export function createAnalysisPipeline(db: ChessLeakDatabase, engine: Engine): AnalysisPipeline {
  return new AnalysisPipeline(db, engine)
}
