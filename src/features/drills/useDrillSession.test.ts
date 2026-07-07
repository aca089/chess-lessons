// Integration test: T031 wires T017's real SM-2 scheduler + `getDailyQueue`
// into this hook (replacing the T016 placeholder). Asserted through the hook
// itself, not just the pure `srs.ts` functions, per this task's AC.
import 'fake-indexeddb/auto'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDatabase } from '../../lib/db/schema'
import { getDrillCards, putDrillCards } from '../../lib/db'
import type { DrillCard } from '../../lib/db/types'
import { attemptMove } from './session'
import { useDrillSession } from './useDrillSession'

const USERNAME = 'alice'
const MATE_IN_1_FEN = '6k1/5ppp/8/8/8/8/8/R6K w - - 0 1'
const DAY_MS = 24 * 60 * 60 * 1000

function makeCard(overrides: Partial<DrillCard> = {}): DrillCard {
  return {
    id: 'g1:5',
    username: USERNAME,
    fen: MATE_IN_1_FEN,
    sideToMove: 'w',
    solutionLine: ['Ra8'],
    userMove: 'Kh2',
    gameId: 'g1',
    playedAt: 1_700_000_000,
    srs: { interval: 0, ease: 2.5, dueAt: 0, reps: 0 },
    ...overrides,
  }
}

describe('useDrillSession + SM-2 wiring (T031)', () => {
  let db: ReturnType<typeof createDatabase>

  beforeEach(async () => {
    db = createDatabase(`t031-${Math.random()}`)
    await db.open()
  })

  afterEach(async () => {
    db.close()
  })

  it('grades a finished card via recordAttempt, not the old fixed-delay placeholder', async () => {
    await putDrillCards(db, [makeCard()])
    const now = 1_000_000

    const { result } = renderHook(() => useDrillSession(db, USERNAME, { now }))

    await waitFor(() => expect(result.current.state.loading).toBe(false))
    expect(result.current.state.current).toBeDefined()

    await act(async () => {
      const current = result.current.state.current!
      const { state: nextState, outcome } = attemptMove(current, { from: 'a1', to: 'a8' })
      expect(outcome.kind).toBe('correct')
      result.current.setCurrent(() => nextState)
      await result.current.finishCurrentCard()
    })

    const [saved] = await getDrillCards(db, USERNAME)
    // Real SM-2 first-clean-solve: fixed 2-day interval, ease unchanged,
    // reps incremented once -- not the placeholder's flat "+2 days from now"
    // (same numeric result here, but reps/ease fields prove it's recordAttempt).
    expect(saved!.srs.reps).toBe(1)
    expect(saved!.srs.interval).toBe(2)
    expect(saved!.srs.ease).toBe(2.5)
    expect(saved!.srs.dueAt).toBe(now + 2 * DAY_MS)
    expect(saved!.srs.retired).toBeUndefined()
  })

  it('a card solved clean repeatedly progresses through SM-2 intervals and eventually retires out of the queue', async () => {
    let now = 0
    await putDrillCards(db, [makeCard({ srs: { interval: 0, ease: 2.5, dueAt: now, reps: 0 } })])

    const { result, rerender } = renderHook(({ now: n }) => useDrillSession(db, USERNAME, { now: n }), {
      initialProps: { now },
    })

    await waitFor(() => expect(result.current.state.loading).toBe(false))

    const expectedIntervals = [2, 5, 12.5, 31.25, 78.125]

    for (const expectedInterval of expectedIntervals) {
      await waitFor(() => expect(result.current.state.current).toBeDefined())
      await act(async () => {
        const current = result.current.state.current!
        const { state: nextState } = attemptMove(current, { from: 'a1', to: 'a8' })
        result.current.setCurrent(() => nextState)
        await result.current.finishCurrentCard()
      })

      const [saved] = await getDrillCards(db, USERNAME)
      expect(saved!.srs.interval).toBeCloseTo(expectedInterval)

      // Advance the clock to the card's new dueAt and re-render so the next
      // loop iteration's queue-load picks it back up (mirrors a user coming
      // back on the day it's due).
      now = saved!.srs.dueAt
      rerender({ now })
      await waitFor(() => expect(result.current.state.loading).toBe(false))
    }

    // 5th clean solve: reps=5, interval=78.125 > 60 -> retired.
    const [finalCard] = await getDrillCards(db, USERNAME)
    expect(finalCard!.srs.reps).toBe(5)
    expect(finalCard!.srs.retired).toBe(true)

    // T039: the queue is never empty — a retired game-sourced card must not resurface itself,
    // but the (now-empty) slot it vacated is topped up with a library card instead of the queue
    // going empty outright.
    rerender({ now: finalCard!.srs.dueAt + 1 })
    await waitFor(() => expect(result.current.state.loading).toBe(false))
    expect(result.current.empty).toBe(false)
    expect(result.current.state.current?.card.id).not.toBe(finalCard!.id)
    expect(result.current.state.current?.card.source).toBe('library')
  })

  it('keeps `now` stable across re-renders when the caller does not pass one (no per-render recompute regression)', async () => {
    await putDrillCards(db, [makeCard({ srs: { interval: 0, ease: 2.5, dueAt: 0, reps: 0 } })])

    const { result, rerender } = renderHook(() => useDrillSession(db, USERNAME, { cap: 1 }))

    await waitFor(() => expect(result.current.state.loading).toBe(false))
    expect(result.current.state.current).toBeDefined()
    const firstCardId = result.current.state.current!.card.id

    // Finish the one card in the queue; per T039 the queue's single slot (cap: 1) is topped up
    // with a library card rather than the session completing outright — the important regression
    // check (T016 deviation entry) is that `now` staying stable across renders doesn't cause the
    // queue to silently reload and reset back to the *same* just-finished card.
    await act(async () => {
      const current = result.current.state.current!
      const { state: nextState } = attemptMove(current, { from: 'a1', to: 'a8' })
      result.current.setCurrent(() => nextState)
      await result.current.finishCurrentCard()
    })

    rerender()
    expect(result.current.state.current?.card.id).not.toBe(firstCardId)
  })
})
