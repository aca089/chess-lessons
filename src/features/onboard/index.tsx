// Onboarding screen: username entry and game import (T006).
// UX per docs/PRODUCT.md screen 1: one field, no signup, no onboarding
// questions. Demoted to a pure entry state by T035 — it no longer decides
// where an existing profile goes; RootRoute (src/app/RootRoute.tsx) only
// renders this component once IndexedDB hydration has confirmed there is no
// active profile, so this screen never needs its own redirect-on-mount check.
import { useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Screen } from '../../app/Screen'
import { useAppStore } from '../../app/store'
import { db, getAllProfiles, setActiveUsername } from '../../lib/db'
import { importUser, UserNotFound, type ImportProgress } from '../../lib/import'
import { ProfileList } from './ProfileList'
import { useKnownProfiles } from './useKnownProfiles'
import { UsernameBadge } from './UsernameBadge'

type ImportPhase = 'idle' | 'importing' | 'error'

export default function OnboardScreen() {
  const navigate = useNavigate()
  const setUsername = useAppStore((s) => s.setUsername)
  const knownProfiles = useKnownProfiles(useCallback(() => getAllProfiles(db), []))

  const [usernameInput, setUsernameInput] = useState('')
  const [phase, setPhase] = useState<ImportPhase>('idle')
  const [errorKind, setErrorKind] = useState<'not-found' | 'network' | undefined>(undefined)
  const [progress, setProgress] = useState<ImportProgress | undefined>(undefined)
  const [profileInfo, setProfileInfo] = useState<
    { username: string; rating?: number; avatar?: string } | undefined
  >(undefined)
  const navigatedRef = useRef(false)

  const handleSelectProfile = useCallback(
    async (username: string) => {
      await setActiveUsername(db, username)
      setUsername(username)
      navigate('/')
    },
    [navigate, setUsername],
  )

  const runImport = useCallback(
    async (username: string) => {
      navigatedRef.current = false
      setPhase('importing')
      setErrorKind(undefined)
      setProgress(undefined)
      setProfileInfo(undefined)

      try {
        const result = await importUser(db, username, (p) => {
          setProgress(p)
          setProfileInfo({ username: p.username, rating: p.rating, avatar: p.avatar })
          // Navigate as soon as the first game lands, per acceptance
          // criteria — import keeps running in the background via the
          // in-flight importUser promise below.
          if (!navigatedRef.current && p.gamesImported > 0) {
            navigatedRef.current = true
            setUsername(p.username)
            navigate('/analyze')
          }
        })

        setProfileInfo({ username: result.username, rating: result.rating, avatar: result.avatar })

        if (!navigatedRef.current) {
          navigatedRef.current = true
          setUsername(result.username)
          navigate('/analyze')
        }
      } catch (err) {
        if (err instanceof UserNotFound) {
          setErrorKind('not-found')
        } else {
          setErrorKind('network')
        }
        setPhase('error')
      }
    },
    [navigate, setUsername],
  )

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = usernameInput.trim()
    if (!trimmed) return
    void runImport(trimmed)
  }

  function handleRetry() {
    if (!usernameInput.trim()) return
    void runImport(usernameInput.trim())
  }

  return (
    <Screen title="Welcome">
      <h1 className="text-xl font-semibold">Chess Leak Finder</h1>
      <p className="mt-2 text-slate-400">
        Enter your Chess.com username. We&rsquo;ll fetch your Rapid games and diagnose what&rsquo;s
        costing you rating — no signup required.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 flex gap-2">
        <label htmlFor="username" className="sr-only">
          Chess.com username
        </label>
        <input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Chess.com username"
          value={usernameInput}
          onChange={(e) => setUsernameInput(e.target.value)}
          disabled={phase === 'importing'}
          className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-400"
        />
        <button
          type="submit"
          disabled={phase === 'importing' || !usernameInput.trim()}
          className="shrink-0 rounded-lg bg-emerald-500 px-4 py-2 font-medium text-slate-900 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {phase === 'importing' ? 'Importing…' : 'Start'}
        </button>
      </form>

      {phase === 'error' && errorKind === 'not-found' && (
        <p role="alert" className="mt-4 text-sm text-rose-400">
          User not found. Check the username and try again.
        </p>
      )}

      {phase === 'error' && errorKind === 'network' && (
        <div role="alert" className="mt-4 rounded-lg border border-rose-800 bg-rose-950/40 p-3">
          <p className="text-sm text-rose-300">
            Couldn&rsquo;t reach Chess.com. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-2 rounded-lg bg-rose-500/20 px-3 py-1.5 text-sm font-medium text-rose-200 hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      )}

      {phase === 'importing' && profileInfo && (
        <div className="mt-6 space-y-3">
          <UsernameBadge
            username={profileInfo.username}
            rating={profileInfo.rating}
            avatar={profileInfo.avatar}
          />
          <p className="text-sm text-slate-400">
            {progress
              ? `Fetched ${progress.monthsFetched} of ${progress.monthsTotal} months · ${progress.gamesImported} rapid games`
              : 'Fetching profile…'}
          </p>
        </div>
      )}

      {phase === 'idle' && (
        <ProfileList profiles={knownProfiles} onSelect={(u) => void handleSelectProfile(u)} />
      )}
    </Screen>
  )
}
