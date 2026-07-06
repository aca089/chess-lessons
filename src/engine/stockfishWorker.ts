// Web Worker wrapper around a Stockfish WASM build. Owns the raw UCI handshake and command
// sequencing; StockfishEngine (index.ts) is the public-facing promise API built on top of this.
import { EngineCrashError, EngineTimeoutError } from './errors'
import { parseBestMoveLine, parseInfoLine, type UciSearchResult } from './uciProtocol'
import { selectStockfishBuild, type StockfishBuild } from './stockfishAssets'

export interface EvaluateOptions {
  movetimeMs?: number
  depth?: number
  /** Safety timeout in ms; if the engine hasn't produced bestmove by then, reject and restart. Default 10000. */
  timeoutMs?: number
}

interface QueuedSearch {
  fen: string
  options: EvaluateOptions
  resolve: (result: UciSearchResult) => void
  reject: (err: Error) => void
}

/**
 * Manages a single Stockfish Worker: boot, UCI handshake, one search at a time (concurrent callers
 * are queued), crash detection/restart, and disposal. This class knows about Worker/postMessage;
 * everything UCI-specific it delegates to uciProtocol.ts.
 */
export class StockfishWorkerManager {
  private worker: Worker | null = null
  private build: StockfishBuild
  private ready: Promise<void> | null = null
  private queue: QueuedSearch[] = []
  private current: QueuedSearch | null = null
  private currentBestSoFar: { depth: number; cp?: number; mate?: number; pv?: string[] } | null = null
  private timeoutHandle: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  /** Set while bootAndHandshake()'s promise is in flight, so dispose() can settle it immediately
   * instead of leaving any `await this.init()` caller (e.g. search()) hanging forever waiting for
   * a handshake that will now never complete (see T034 completion notes). */
  private pendingHandshakeReject: ((err: Error) => void) | null = null

  constructor(build: StockfishBuild = selectStockfishBuild()) {
    this.build = build
  }

  get threaded(): boolean {
    return this.build.threaded
  }

  /** Boots the worker and completes the UCI handshake (uci -> uciok, isready -> readyok). Idempotent. */
  async init(): Promise<void> {
    if (this.disposed) throw new Error('Cannot init a disposed engine')
    if (this.ready) return this.ready
    this.ready = this.bootAndHandshake()
    return this.ready
  }

  private bootAndHandshake(): Promise<void> {
    return new Promise((resolve, reject) => {
      const settleReject = (err: Error): void => {
        this.pendingHandshakeReject = null
        reject(err)
      }
      this.pendingHandshakeReject = settleReject

      let worker: Worker
      try {
        worker = new Worker(this.build.workerScriptUrl, { name: 'stockfish' })
      } catch (err) {
        settleReject(err instanceof Error ? err : new Error(String(err)))
        return
      }
      this.worker = worker

      const onHandshakeMessage = (event: MessageEvent<string>): void => {
        const line = event.data
        if (typeof line !== 'string') return
        if (line.trim() === 'uciok') {
          worker.postMessage('isready')
        } else if (line.trim() === 'readyok') {
          worker.removeEventListener('message', onHandshakeMessage)
          this.attachRuntimeListeners(worker)
          this.pendingHandshakeReject = null
          resolve()
        }
      }
      worker.addEventListener('message', onHandshakeMessage)
      worker.addEventListener('error', (err) => {
        settleReject(new EngineCrashError(`Stockfish worker failed to start: ${err.message}`))
      })

      worker.postMessage('uci')
    })
  }

  private attachRuntimeListeners(worker: Worker): void {
    worker.addEventListener('message', (event: MessageEvent<string>) => {
      this.handleLine(event.data)
    })
    worker.addEventListener('error', () => {
      this.handleCrash()
    })
  }

  private handleLine(line: string): void {
    if (typeof line !== 'string') return
    const info = parseInfoLine(line)
    if (info) {
      if (info.depth !== undefined) {
        this.currentBestSoFar = {
          depth: info.depth,
          ...(info.cp !== undefined ? { cp: info.cp } : {}),
          ...(info.mate !== undefined ? { mate: info.mate } : {}),
          ...(info.pv !== undefined ? { pv: info.pv } : {}),
        }
      }
      return
    }
    const bestMove = parseBestMoveLine(line)
    if (bestMove) {
      this.completeCurrentSearch(bestMove.bestMove)
    }
  }

  private completeCurrentSearch(bestMove: string): void {
    const search = this.current
    if (!search) return
    this.clearTimeout()
    this.current = null
    const best = this.currentBestSoFar
    this.currentBestSoFar = null

    if (bestMove === '(none)' || !best) {
      search.reject(new EngineCrashError('Engine returned no usable search result'))
    } else {
      const result: UciSearchResult = {
        depth: best.depth,
        pv: best.pv ?? [],
        bestMove,
        ...(best.cp !== undefined ? { cp: best.cp } : {}),
        ...(best.mate !== undefined ? { mate: best.mate } : {}),
      }
      search.resolve(result)
    }
    this.pump()
  }

  /** Queue a search for the given position; resolves/rejects when this search's bestmove arrives. */
  async search(fen: string, options: EvaluateOptions = {}): Promise<UciSearchResult> {
    if (this.disposed) throw new Error('Cannot search on a disposed engine')
    await this.init()
    // dispose() (or a crash+failed-restart) can resolve/settle while this call was awaiting
    // init() above — without this check the search below would queue against a worker that no
    // longer exists (or never will), and pump()'s `!this.worker` guard would silently no-op
    // forever, leaving this promise permanently unresolved (the root cause of T034's browser
    // stall: React StrictMode's dev-mode double-effect-mount disposes the first Engine while its
    // Worker boot/handshake is still in flight, and the pending evaluate() call from the first
    // pipeline run hung forever with no rejection, no timeout, and no visible error).
    if (this.disposed || !this.worker) {
      throw new EngineCrashError('Engine disposed or worker unavailable before search could start')
    }
    return new Promise<UciSearchResult>((resolve, reject) => {
      this.queue.push({ fen, options, resolve, reject })
      this.pump()
    })
  }

  private pump(): void {
    if (this.current || this.queue.length === 0 || !this.worker) return
    const next = this.queue.shift()
    if (!next) return
    this.current = next
    this.currentBestSoFar = null

    const worker = this.worker
    worker.postMessage('ucinewgame')
    worker.postMessage(`position fen ${next.fen}`)

    const { movetimeMs, depth } = next.options
    if (depth !== undefined) {
      worker.postMessage(`go depth ${depth}`)
    } else {
      worker.postMessage(`go movetime ${movetimeMs ?? 100}`)
    }

    const timeoutMs = next.options.timeoutMs ?? 10_000
    this.timeoutHandle = setTimeout(() => {
      this.handleTimeout()
    }, timeoutMs)
  }

  private clearTimeout(): void {
    if (this.timeoutHandle !== null) {
      clearTimeout(this.timeoutHandle)
      this.timeoutHandle = null
    }
  }

  private handleTimeout(): void {
    const search = this.current
    if (!search) return
    this.current = null
    this.currentBestSoFar = null
    search.reject(new EngineTimeoutError())
    void this.restart()
  }

  private handleCrash(): void {
    const search = this.current
    this.current = null
    this.currentBestSoFar = null
    this.clearTimeout()
    if (search) {
      search.reject(new EngineCrashError())
    }
    // Reject anything still queued too — the worker is gone, they can't be served.
    const pending = this.queue.splice(0, this.queue.length)
    for (const q of pending) {
      q.reject(new EngineCrashError('Engine crashed before this search could run'))
    }
    void this.restart()
  }

  private async restart(): Promise<void> {
    if (this.disposed) return
    this.terminateWorker()
    this.ready = null
    try {
      await this.init()
      // Serve anything that was queued (or arrived) while the worker was down.
      this.pump()
    } catch {
      // Restart failed (e.g. asset load error); leave the engine uninitialized. The next search()
      // call will attempt init() again.
    }
  }

  private terminateWorker(): void {
    if (this.worker) {
      this.worker.terminate()
      this.worker = null
    }
  }

  /** Cleanly terminates the worker and rejects any pending/queued searches. Safe to call multiple times. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clearTimeout()
    // Settle a boot/handshake in flight so any search() call awaiting init() (this.ready) above
    // wakes up immediately with a rejection instead of hanging forever once the worker it was
    // waiting on is terminated below (see T034 completion notes for the exact race).
    if (this.pendingHandshakeReject) {
      const rejectHandshake = this.pendingHandshakeReject
      this.pendingHandshakeReject = null
      rejectHandshake(new EngineCrashError('Engine disposed before handshake completed'))
    }
    const search = this.current
    this.current = null
    if (search) {
      search.reject(new EngineCrashError('Engine disposed'))
    }
    const pending = this.queue.splice(0, this.queue.length)
    for (const q of pending) {
      q.reject(new EngineCrashError('Engine disposed'))
    }
    this.terminateWorker()
    this.ready = null
  }
}
