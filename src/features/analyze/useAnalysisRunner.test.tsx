// Hook-level tests for useAnalysisRunner (T034): start-wiring for a fresh profile, honest
// pause/error states, and the stall watchdog / engine-crash surfacing added by this task.
// Uses a mocked Engine + AnalysisPipeline (not the real Worker) so these tests exercise the
// hook's own lifecycle wiring, independent of engine internals (already covered by
// src/engine/pipeline.test.ts and src/engine/stockfishWorker.test.ts).
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { createDatabase, upsertGames, type ChessLeakDatabase } from '../../lib/db'
import type { GameRecord } from '../../lib/db/types'

type AnalyzeAllArgs = {
  onGameComplete?: (p: { gameId: string; completed: number; total: number; avgSecondsPerGame: number }) => void
  onShallowDone?: (gameId: string) => void
  onStall?: () => void
}

/** Records every AnalysisPipeline instance created via the mocked factory below, so tests can
 * drive callbacks and assert on calls (pause/resume/stop/analyzeAll) without a real engine. */
class FakePipeline {
  analyzeAllCalls: AnalyzeAllArgs[] = []
  pauseCalls = 0
  resumeCalls = 0
  stopCalls = 0
  private currentReject: ((err: Error) => void) | null = null

  async analyzeAll(callbacks: AnalyzeAllArgs = {}): Promise<void> {
    this.analyzeAllCalls.push(callbacks)
    return new Promise<void>((_resolve, reject) => {
      this.currentReject = reject
    })
  }

  pause(): void {
    this.pauseCalls++
  }

  resume(): void {
    this.resumeCalls++
  }

  stop(): void {
    this.stopCalls++
  }

  /** Test helper: simulate the in-flight analyzeAll() call rejecting (engine crash path). */
  rejectCurrent(err: Error): void {
    this.currentReject?.(err)
    this.currentReject = null
  }
}

let lastPipeline: FakePipeline | null = null
let pipelinesCreated: FakePipeline[] = []
let engineDisposeCalls = 0

vi.mock('../../engine', () => ({
  createEngine: () => ({ dispose: () => engineDisposeCalls++ }),
}))

vi.mock('../../engine/pipeline', () => ({
  createAnalysisPipeline: () => {
    const p = new FakePipeline()
    lastPipeline = p
    pipelinesCreated.push(p)
    return p
  },
}))

// Imported after the mocks above so the mocked modules are the ones actually wired in.
const { useAnalysisRunner } = await import('./useAnalysisRunner')

let db: ChessLeakDatabase

function makeGame(id: string, endTime: number): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'B01',
    endTime,
    white: { username: 'alice', rating: 1200, result: 'win' },
    black: { username: 'bob', rating: 1180, result: 'checkmated' },
    termination: 'alice won by checkmate',
    moves: [{ san: 'e4', fenAfter: 'fen-1' }],
  }
}

beforeEach(async () => {
  db = createDatabase(`test-analysis-runner-${Math.random()}`)
  await db.open()
  lastPipeline = null
  pipelinesCreated = []
  engineDisposeCalls = 0
})

afterEach(async () => {
  vi.restoreAllMocks()
  await db.delete()
})

describe('useAnalysisRunner start-wiring', () => {
  it('invokes analyzeAll on mount for a fresh profile with games already imported', async () => {
    await upsertGames(db, [makeGame('g1', 1000)])

    renderHook(() => useAnalysisRunner(db))

    await waitFor(() => expect(lastPipeline?.analyzeAllCalls.length).toBe(1))
  })

  it('starting a second hook instance (simulating StrictMode double-mount) does not leave the pipeline stuck: the surviving instance still analyzeAll()s and progresses', async () => {
    await upsertGames(db, [makeGame('g1', 1000)])

    // Simulate React StrictMode's dev-mode mount -> cleanup -> mount by rendering, unmounting,
    // then rendering again — this is the exact sequence that exposed T034's root cause (dispose()
    // racing bootAndHandshake()) at the engine layer; at the hook level we assert the *symptom*
    // this task guards against structurally: a second, real mount always gets its own
    // analyzeAll() call and is never silently starved because a prior instance's engine/pipeline
    // was torn down.
    const first = renderHook(() => useAnalysisRunner(db))
    const firstPipeline = lastPipeline
    first.unmount()
    expect(firstPipeline?.stopCalls).toBe(1)
    expect(engineDisposeCalls).toBe(1)

    const second = renderHook(() => useAnalysisRunner(db))
    await waitFor(() => expect(lastPipeline).not.toBe(firstPipeline))
    await waitFor(() => expect(lastPipeline?.analyzeAllCalls.length).toBe(1))

    // Drive the second (surviving) pipeline's progress callback and confirm the hook's state
    // actually updates — proving the second mount is live, not stuck at 0.
    const onGameComplete = lastPipeline?.analyzeAllCalls[0]?.onGameComplete
    act(() => {
      onGameComplete?.({ gameId: 'g1', completed: 1, total: 1, avgSecondsPerGame: 2 })
    })
    await waitFor(() => expect(second.result.current.analyzedGames).toBe(1))
    second.unmount()
  })
})

describe('useAnalysisRunner error surfacing (T034)', () => {
  it('surfaces a stall error when the pipeline calls onStall', async () => {
    await upsertGames(db, [makeGame('g1', 1000)])
    const { result, unmount } = renderHook(() => useAnalysisRunner(db))

    await waitFor(() => expect(lastPipeline?.analyzeAllCalls.length).toBe(1))
    expect(result.current.error).toBeUndefined()

    const onStall = lastPipeline?.analyzeAllCalls[0]?.onStall
    act(() => {
      onStall?.()
    })

    await waitFor(() => expect(result.current.error).toBe('stalled'))
    unmount()
  })

  it('surfaces an engine-crashed error when analyzeAll() rejects', async () => {
    await upsertGames(db, [makeGame('g1', 1000)])
    const { result, unmount } = renderHook(() => useAnalysisRunner(db))

    await waitFor(() => expect(lastPipeline?.analyzeAllCalls.length).toBe(1))

    act(() => {
      lastPipeline?.rejectCurrent(new Error('worker crashed'))
    })

    await waitFor(() => expect(result.current.error).toBe('engine-crashed'))
    unmount()
  })

  it('retry() clears the error and starts a fresh engine + pipeline', async () => {
    await upsertGames(db, [makeGame('g1', 1000)])
    const { result, unmount } = renderHook(() => useAnalysisRunner(db))

    await waitFor(() => expect(lastPipeline?.analyzeAllCalls.length).toBe(1))
    const firstPipeline = lastPipeline

    act(() => {
      firstPipeline?.rejectCurrent(new Error('worker crashed'))
    })
    await waitFor(() => expect(result.current.error).toBe('engine-crashed'))

    act(() => {
      result.current.retry()
    })

    expect(result.current.error).toBeUndefined()
    await waitFor(() => expect(lastPipeline).not.toBe(firstPipeline))
    await waitFor(() => expect(lastPipeline?.analyzeAllCalls.length).toBe(1))
    unmount()
  })
})
