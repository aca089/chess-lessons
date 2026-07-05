// Hook driving the leak detail screen (T014). Loads the one leak matching the
// route's `:leakType` param (re-deriving via the same `computeLeaksForUser`
// seam T013 uses, since `leaks` is cheap derived data per ARCHITECTURE.md —
// no separate "leak detail" persistence needed) plus its evidence rows.
// UI-lifecycle glue, not pure lib code (DB reads + React state); no diagnosis
// internals live here.
import { useEffect, useState } from 'react'
import type { ChessLeakDatabase } from '../../../lib/db/schema'
import { getProfile } from '../../../lib/db'
import { computeLeaksForUser } from '../../../lib/diagnosis/wire'
import type { Leak } from '../../../lib/diagnosis/rank'
import { loadEvidenceForLeak, type EvidenceRow } from './evidence'

export interface LeakDetailState {
  loading: boolean
  /** Undefined once loaded if the leak type isn't found for this user (e.g. stale link, below threshold). */
  leak: Leak | undefined
  evidence: EvidenceRow[]
}

export function useLeakDetail(
  db: ChessLeakDatabase,
  username: string | null,
  leakType: string | undefined,
): LeakDetailState {
  const [state, setState] = useState<LeakDetailState>({ loading: true, leak: undefined, evidence: [] })

  useEffect(() => {
    if (!username || !leakType) {
      setState({ loading: false, leak: undefined, evidence: [] })
      return
    }

    let disposed = false

    async function load() {
      const profile = await getProfile(db, username as string)
      const { ranked, collecting } = await computeLeaksForUser(db, username as string, profile?.rating ?? 0)
      const leak = [...ranked, ...collecting].find((l) => l.leakType === leakType)
      if (disposed) return

      if (!leak) {
        setState({ loading: false, leak: undefined, evidence: [] })
        return
      }

      const evidence = await loadEvidenceForLeak(db, username as string, leak)
      if (disposed) return
      setState({ loading: false, leak, evidence })
    }

    void load()

    return () => {
      disposed = true
    }
  }, [db, username, leakType])

  return state
}
