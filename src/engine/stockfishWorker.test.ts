import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StockfishWorkerManager } from './stockfishWorker'
import { EngineCrashError, EngineTimeoutError } from './errors'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/**
 * A fake Worker that records postMessage calls and lets the test script the UCI conversation by
 * calling `worker.emit(line)`. Mirrors the subset of the Worker/EventTarget API stockfishWorker.ts
 * relies on. jsdom does not implement Worker, so this is a hand-rolled test double, not a jsdom gap
 * workaround.
 */
type MessageListener = (event: { data: string }) => void
type ErrorListener = (event: { message: string }) => void

class FakeWorker {
  sent: string[] = []
  private messageListeners: MessageListener[] = []
  private errorListeners: ErrorListener[] = []
  terminated = false

  addEventListener(type: 'message', listener: MessageListener): void
  addEventListener(type: 'error', listener: ErrorListener): void
  addEventListener(type: string, listener: MessageListener | ErrorListener): void {
    if (type === 'message') this.messageListeners.push(listener as MessageListener)
    if (type === 'error') this.errorListeners.push(listener as ErrorListener)
  }

  removeEventListener(type: 'message', listener: MessageListener): void {
    if (type === 'message') {
      this.messageListeners = this.messageListeners.filter((l) => l !== listener)
    }
  }

  postMessage(data: string): void {
    this.sent.push(data)
  }

  terminate(): void {
    this.terminated = true
  }

  /** Test helper: simulate the engine sending a line back to the main thread. */
  emit(line: string): void {
    for (const listener of [...this.messageListeners]) {
      listener({ data: line })
    }
  }

  /** Test helper: simulate a worker error event (e.g. crash). */
  emitError(message = 'boom'): void {
    for (const listener of [...this.errorListeners]) {
      listener({ message })
    }
  }
}

let lastWorker: FakeWorker | null = null

beforeEach(() => {
  lastWorker = null
  vi.stubGlobal(
    'Worker',
    class {
      constructor() {
        lastWorker = new FakeWorker()
        return lastWorker
      }
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** Drives a fresh worker through the standard `uci` -> `uciok` -> `isready` -> `readyok` handshake. */
function completeHandshake(worker: FakeWorker): void {
  worker.emit('id name Stockfish')
  worker.emit('uciok')
  worker.emit('readyok')
}

describe('StockfishWorkerManager', () => {
  it('performs the UCI handshake on init', async () => {
    const manager = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    const initPromise = manager.init()
    // Handshake happens asynchronously relative to worker construction.
    await vi.waitFor(() => expect(lastWorker).not.toBeNull())
    expect(lastWorker!.sent).toContain('uci')
    completeHandshake(lastWorker!)
    await initPromise
    expect(lastWorker!.sent).toContain('isready')
    manager.dispose()
  })

  it('queues a search, sends position + go, and resolves on bestmove', async () => {
    const manager = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    const searchPromise = manager.search(START_FEN, { movetimeMs: 80 })
    await vi.waitFor(() => expect(lastWorker).not.toBeNull())
    completeHandshake(lastWorker!)

    await vi.waitFor(() => expect(lastWorker!.sent).toContain(`position fen ${START_FEN}`))
    expect(lastWorker!.sent).toContain('go movetime 80')

    lastWorker!.emit('info depth 10 score cp 25 nodes 1000 pv e2e4 c7c5')
    lastWorker!.emit('bestmove e2e4 ponder c7c5')

    const result = await searchPromise
    expect(result).toEqual({ depth: 10, cp: 25, pv: ['e2e4', 'c7c5'], bestMove: 'e2e4' })
    manager.dispose()
  })

  it('queues concurrent callers and serves them one at a time in order', async () => {
    const manager = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    const first = manager.search(START_FEN, { movetimeMs: 50 })
    const second = manager.search(START_FEN, { movetimeMs: 50 })
    await vi.waitFor(() => expect(lastWorker).not.toBeNull())
    completeHandshake(lastWorker!)

    await vi.waitFor(() => expect(lastWorker!.sent.filter((c) => c === 'go movetime 50')).toHaveLength(1))

    lastWorker!.emit('info depth 5 score cp 10 pv e2e4')
    lastWorker!.emit('bestmove e2e4')
    const firstResult = await first

    await vi.waitFor(() => expect(lastWorker!.sent.filter((c) => c === 'go movetime 50')).toHaveLength(2))
    lastWorker!.emit('info depth 5 score cp 12 pv d2d4')
    lastWorker!.emit('bestmove d2d4')
    const secondResult = await second

    expect(firstResult.bestMove).toBe('e2e4')
    expect(secondResult.bestMove).toBe('d2d4')
    manager.dispose()
  })

  it('rejects with EngineTimeoutError and restarts the worker if bestmove never arrives', async () => {
    vi.useFakeTimers()
    const manager = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    const searchPromise = manager.search(START_FEN, { movetimeMs: 50, timeoutMs: 1000 })
    // Attach the rejection assertion before advancing timers so the rejection is never briefly
    // "unhandled" between the timer firing and this assertion's .catch being wired up.
    const assertion = expect(searchPromise).rejects.toBeInstanceOf(EngineTimeoutError)

    await vi.waitFor(() => expect(lastWorker).not.toBeNull(), { timeout: 5000 })
    completeHandshake(lastWorker!)
    const timedOutWorker = lastWorker!

    await vi.advanceTimersByTimeAsync(1001)

    await assertion
    expect(timedOutWorker.terminated).toBe(true)
    manager.dispose()
  })

  it('rejects pending and queued searches with EngineCrashError and restarts on worker error', async () => {
    const manager = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    const pending = manager.search(START_FEN, { movetimeMs: 50 })
    const queued = manager.search(START_FEN, { movetimeMs: 50 })
    await vi.waitFor(() => expect(lastWorker).not.toBeNull())
    completeHandshake(lastWorker!)
    const crashedWorker = lastWorker!
    // Let the queued search()'s `await this.init()` continuation run (pushes onto the queue and
    // calls pump()) before the worker "crashes", so the crash has something in flight to reject.
    await vi.waitFor(() => expect(crashedWorker.sent).toContain(`position fen ${START_FEN}`))

    crashedWorker.emitError('worker crashed')

    await expect(pending).rejects.toBeInstanceOf(EngineCrashError)
    await expect(queued).rejects.toBeInstanceOf(EngineCrashError)
    expect(crashedWorker.terminated).toBe(true)

    // The manager restarts itself after a crash; drive that handshake too so dispose() below
    // doesn't leave a dangling init() in flight.
    await vi.waitFor(() => expect(lastWorker).not.toBe(crashedWorker))
    completeHandshake(lastWorker!)
    manager.dispose()
  })

  it('dispose() terminates the worker and rejects any in-flight search', async () => {
    const manager = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    const searchPromise = manager.search(START_FEN, { movetimeMs: 50 })
    await vi.waitFor(() => expect(lastWorker).not.toBeNull())
    completeHandshake(lastWorker!)
    const worker = lastWorker!
    await vi.waitFor(() => expect(worker.sent).toContain(`position fen ${START_FEN}`))

    manager.dispose()

    await expect(searchPromise).rejects.toBeInstanceOf(EngineCrashError)
    expect(worker.terminated).toBe(true)
  })

  it('dispose() is idempotent and safe to call multiple times', async () => {
    const manager = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    manager.dispose()
    expect(() => manager.dispose()).not.toThrow()
  })

  it('dispose() before the UCI handshake completes rejects the in-flight search instead of hanging forever (T034)', async () => {
    // Reproduces the browser stall: a search() call is awaiting init() (the worker has been
    // constructed but never replied uciok/readyok yet) when dispose() fires — as happens when
    // React StrictMode's dev-mode double-effect-mount tears down the first Engine while its
    // Worker is still booting. Before the T034 fix, pump() would silently no-op forever once
    // this.worker was nulled out by terminateWorker(), leaving this promise unresolved.
    const manager = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    const searchPromise = manager.search(START_FEN, { movetimeMs: 50 })
    await vi.waitFor(() => expect(lastWorker).not.toBeNull())
    // Handshake never completes (no uciok/readyok emitted) before dispose.
    expect(lastWorker!.sent).toContain('uci')

    manager.dispose()

    await expect(searchPromise).rejects.toBeInstanceOf(EngineCrashError)
    expect(lastWorker!.terminated).toBe(true)
  })

  it('reports the threaded flag from the selected build', () => {
    const threaded = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: true })
    expect(threaded.threaded).toBe(true)
    threaded.dispose()
    const single = new StockfishWorkerManager({ workerScriptUrl: 'fake.js', threaded: false })
    expect(single.threaded).toBe(false)
    single.dispose()
  })
})
