// Hydrates the list of known local profiles once on mount (T035 "switch
// user" list). Kept separate from ProfileList.tsx so that file only exports
// a component (react-refresh/only-export-components).
import { useEffect, useState } from 'react'
import type { ProfileRecord } from '../../lib/db'

export function useKnownProfiles(
  getAllProfiles: () => Promise<ProfileRecord[]>,
): ProfileRecord[] {
  const [profiles, setProfiles] = useState<ProfileRecord[]>([])

  useEffect(() => {
    let cancelled = false
    void getAllProfiles().then((result) => {
      if (!cancelled) setProfiles(result)
    })
    return () => {
      cancelled = true
    }
  }, [getAllProfiles])

  return profiles
}
