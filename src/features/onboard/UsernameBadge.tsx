// Small "switch user" affordance shown wherever the active username is
// displayed (acceptance criterion: exists wherever the username is shown).
// Clicking it clears the active profile in app state and routes back to
// onboarding so the user can type a different username; existing profiles'
// data in IndexedDB is left completely untouched (ADR-0006).
import { useNavigate } from 'react-router-dom'
import { useAppStore } from '../../app/store'

interface UsernameBadgeProps {
  username: string
  rating?: number
  avatar?: string
}

export function UsernameBadge({ username, rating, avatar }: UsernameBadgeProps) {
  const navigate = useNavigate()
  const setUsername = useAppStore((s) => s.setUsername)

  function handleSwitchUser() {
    setUsername(null)
    navigate('/')
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-800/50 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        {avatar && (
          <img
            src={avatar}
            alt=""
            className="h-8 w-8 shrink-0 rounded-full object-cover"
          />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-100">{username}</p>
          {rating !== undefined && <p className="text-xs text-slate-400">Rapid {rating}</p>}
        </div>
      </div>
      <button
        type="button"
        onClick={handleSwitchUser}
        className="shrink-0 text-xs font-medium text-emerald-400 hover:text-emerald-300"
      >
        Switch user
      </button>
    </div>
  )
}
