// Lists existing local profiles on the onboarding entry state so "switch
// user" (T035) is one tap, not a re-typed username. Never mutates or deletes
// any other profile's data (ADR-0006) — selecting one only flips
// `meta.activeUsername` via `setActiveUsername`.
import type { ProfileRecord } from '../../lib/db'

interface ProfileListProps {
  profiles: ProfileRecord[]
  onSelect: (username: string) => void
}

export function ProfileList({ profiles, onSelect }: ProfileListProps) {
  if (profiles.length === 0) return null

  return (
    <div className="mt-6">
      <h2 className="text-sm font-semibold text-slate-300">Or switch to an existing profile</h2>
      <ul className="mt-2 space-y-2">
        {profiles.map((profile) => (
          <li key={profile.username}>
            <button
              type="button"
              onClick={() => onSelect(profile.username)}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-800/50 px-3 py-2 text-left transition-colors hover:border-emerald-400"
            >
              <span className="truncate text-sm font-medium text-slate-100">{profile.username}</span>
              {profile.rating !== undefined && (
                <span className="shrink-0 text-xs text-slate-400">Rapid {profile.rating}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
