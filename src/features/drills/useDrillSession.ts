// Hook driving the drill screen (T016): loads today's due queue, tracks the
// active card's session state, and reports each finished card's result to
// T017's real SM-2 scheduler (T031 wiring — closes T017's "wired into the
// T016 result hook" AC). The queue comes from the single queue-policy entry
// point, `library/queue.ts`'s `getDailyQueueForUser` (T039: due game-sourced
// cards first via srs.ts's `getMixedDailyQueue`/`getDailyQueue`, then
// leak-matched library top-up) — the session.ts copy was deleted (M2 review
// minor 3, single source of truth).
//
// UI-lifecycle glue (DB reads + React state), same pattern as
// report/useReport.ts and report/detail/useLeakDetail.ts — no diagnosis/db
// internals invented here.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChessLeakDatabase } from '../../lib/db/schema'
import { getGame, putDrillCard } from '../../lib/db'
import type { DrillCard } from '../../lib/db/types'
import { generateDrillsForUser } from '../../lib/drills/generate'
import { getDailyQueueForUser } from '../../lib/drills/library'
import { recordAttempt } from '../../lib/drills/srs'
import { gradeSession, startCardSession, type CardSessionState, type DrillGrade } from './session'

export interface DrillProvenance {
  /** Opponent username (game-sourced) or the curated theme text (library) — see `source`. */
  opponent: string
  playedAt: number
  gameUrl?: string
  /** `'library'` for a curated practice card, undefined for a game-sourced one (T039 badges). */
  source?: 'library'
}

export interface SessionSummaryEntry {
  cardId: string
  grade: DrillGrade
}

export interface DrillSessionState {
  loading: boolean
  /** Cards in today's queue that haven't been completed yet. */
  queue: DrillCard[]
  /** The card currently being solved, if any. */
  current: CardSessionState | undefined
  /** Provenance (opponent/date) for the current card's source game, if loaded. */
  provenance: DrillProvenance | undefined
  /** Results so far this session, for the end-of-queue summary. */
  results: SessionSummaryEntry[]
  totalInSession: number
}

/**
 * Result hook signature: given a finished card + grade, returns its updated
 * `srs`. The shipped default is `recordAttempt` (src/lib/drills/srs.ts) —
 * real SM-2 interval/ease math plus retirement. Overridable only for tests
 * that want to inject a fake, deterministic hook.
 */
export type SrsResultHook = (card: DrillCard, grade: DrillGrade, now: number) => DrillCard['srs']

/** Shipped result hook: T017's real scheduler. */
export const defaultSrsResultHook: SrsResultHook = (card, grade, now) => recordAttempt(card, grade, now)

/**
 * Library cards (T039) have no source game — their provenance is the curated theme, not an
 * opponent/date pulled from the `games` table. `theme` is always set on a library card (the
 * loader always fills it in), but the fallback string keeps this defensive rather than assuming.
 */
function libraryProvenance(card: DrillCard): DrillProvenance {
  return { opponent: card.theme ?? 'practice position', playedAt: card.playedAt, source: 'library' }
}

async function loadProvenance(db: ChessLeakDatabase, card: DrillCard, username: string): Promise<DrillProvenance> {
  if (card.source === 'library') return libraryProvenance(card)
  const record = await getGame(db, card.gameId)
  if (!record) return { opponent: 'unknown opponent', playedAt: card.playedAt }
  const isWhite = record.white.username.toLowerCase() === username.toLowerCase()
  const opponent = isWhite ? record.black.username : record.white.username
  return { opponent, playedAt: card.playedAt, gameUrl: record.url }
}

export interface UseDrillSessionOptions {
  now?: number
  cap?: number
  resultHook?: SrsResultHook
}

export function useDrillSession(
  db: ChessLeakDatabase,
  username: string | null,
  options: UseDrillSessionOptions = {},
) {
  // `now` must stay stable across re-renders when the caller doesn't supply
  // one — `options.now ?? Date.now()` recomputed on every render would feed
  // a new value into the load effect's deps below every time, re-querying
  // `getDrillCards` (and re-filtering by dueAt) after every state change,
  // including right after `finishCurrentCard` pushes a card's `dueAt` into
  // the future — which would flip the queue back to "empty" the instant a
  // card is finished. Captured once per mount via useState's lazy initializer.
  const [fallbackNow] = useState(() => Date.now())
  const now = options.now ?? fallbackNow
  const cap = options.cap ?? 6
  const resultHook = options.resultHook ?? defaultSrsResultHook

  const [state, setState] = useState<DrillSessionState>({
    loading: true,
    queue: [],
    current: undefined,
    provenance: undefined,
    results: [],
    totalInSession: 0,
  })

  // Mirrors `state` synchronously so `finishCurrentCard` (an async callback)
  // can read the card it's finishing without racing a stale closure over
  // `state` captured at the time the callback was created.
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    if (!username) {
      setState((prev) => ({ ...prev, loading: false }))
      return
    }
    let disposed = false
    // Re-firing this effect (e.g. the caller passing a new `now`) must flip
    // `loading` back to `true` synchronously. Callers/tests use
    // `waitFor(() => !state.loading)` as the signal that the *current*
    // deps' load has finished; if `loading` stayed `false` from a prior run
    // while this run's async work (generateDrillsForUser/getDrillCards) is
    // still in flight, that `waitFor` resolves immediately against stale
    // state, and if this run's own `setState` then loses a race with a
    // subsequent rerender's cleanup (`disposed` flips before the awaits
    // settle), the stale state is never corrected — surfacing as a queue
    // that looks non-empty long after every card retired.
    setState((prev) => (prev.loading ? prev : { ...prev, loading: true }))

    async function load() {
      // A user who goes straight to /drills without ever visiting /report
      // must still get cards (this task's AC) — /report's useReport hook
      // triggers generation after leak recompute, but that's not guaranteed
      // to have run yet for this session. Best-effort: generation failure
      // (e.g. no analyzed games yet) shouldn't block showing whatever cards
      // already exist. `now` (this hook's own stable clock) is passed
      // through explicitly so a freshly generated card's `dueAt` lines up
      // with the same clock `getDailyQueue` filters by below — using
      // `Date.now()` internally here would stamp `dueAt` a tick *after* the
      // `now` already captured at mount, making a brand-new card look "not
      // yet due" and silently disappear from its own first queue.
      try {
        await generateDrillsForUser(db, username as string, now)
      } catch {
        // best-effort, see comment above
      }
      if (disposed) return
      const queue = await getDailyQueueForUser(db, username as string, now, cap)
      if (disposed) return
      const first = queue[0]
      const provenance = first ? await loadProvenance(db, first, username as string) : undefined
      if (disposed) return
      setState({
        loading: false,
        queue,
        current: first ? startCardSession(first) : undefined,
        provenance,
        results: [],
        totalInSession: queue.length,
      })
    }

    void load()
    return () => {
      disposed = true
    }
  }, [db, username, now, cap])

  const setCurrent = useCallback((updater: (s: CardSessionState) => CardSessionState) => {
    setState((prev) => (prev.current ? { ...prev, current: updater(prev.current) } : prev))
  }, [])

  /**
   * Finishes the current card: persists its SRS update, records the result,
   * and advances to the next card. The DB write happens here (awaited by the
   * caller), not inside the `setState` updater — updater functions must stay
   * pure/side-effect-free since React may invoke them more than once for the
   * same commit, which would otherwise risk a duplicate or out-of-order write.
   */
  const finishCurrentCard = useCallback(async () => {
    const currentAtCallTime = stateRef.current.current
    if (!currentAtCallTime) return

    const grade = gradeSession(currentAtCallTime)
    const updatedSrs = resultHook(currentAtCallTime.card, grade, now)
    const updatedCard: DrillCard = { ...currentAtCallTime.card, srs: updatedSrs }
    await putDrillCard(db, updatedCard)

    setState((prev) => {
      if (!prev.current || prev.current.card.id !== currentAtCallTime.card.id) return prev
      const remaining = prev.queue.slice(1)
      const next = remaining[0]
      return {
        ...prev,
        queue: remaining,
        current: next ? startCardSession(next) : undefined,
        provenance: undefined, // reloaded by the effect below
        results: [...prev.results, { cardId: prev.current.card.id, grade }],
      }
    })
  }, [db, resultHook, now])

  // Load provenance for whichever card becomes current after `finishCurrentCard`.
  useEffect(() => {
    if (!state.current || !username) return
    let disposed = false
    void loadProvenance(db, state.current.card, username).then((p) => {
      if (!disposed) setState((prev) => ({ ...prev, provenance: p }))
    })
    return () => {
      disposed = true
    }
    // Only re-run when the current card identity changes, not on every session tweak.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.current?.card.id])

  // Cheap booleans derived every render — not worth memoizing, which avoids
  // the exhaustive-deps churn of depending on the nested `state.current`.
  const empty = !state.loading && state.totalInSession === 0
  const sessionComplete = !state.loading && state.totalInSession > 0 && !state.current

  return { state, setCurrent, finishCurrentCard, empty, sessionComplete }
}
