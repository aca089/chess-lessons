// App shell (T035 redesign, replacing T002's four-tab top nav per
// docs/PRODUCT.md's Navigation model / direct product-owner feedback):
//   - >=768px: persistent left sidebar (app name, Analyze/Report/Drills,
//     profile block at the bottom with a switch-user/re-sync menu).
//   - <768px: bottom tab bar with the three destinations + a slim top bar
//     (app name + tappable profile chip opening the same menu).
// "Start"/onboarding is not a nav destination in either layout — it's an
// entry state rendered by RootRoute at "/" only when no profile is active.
import { NavLink, Outlet } from 'react-router-dom'
import { db } from '../lib/db'
import { ProfileMenu } from './ProfileMenu'
import { SyncControl } from './SyncControl'
import { useActiveProfile } from './useActiveProfile'
import { useHydrateActiveUsername } from './useHydrateActiveUsername'

const NAV_ITEMS = [
  { to: '/analyze', label: 'Analyze' },
  { to: '/report', label: 'Report' },
  { to: '/drills', label: 'Drills' },
] as const

function navLinkClassName({ isActive }: { isActive: boolean }): string {
  return [
    'flex min-h-11 flex-1 items-center justify-center py-2 text-sm font-medium transition-colors md:flex-none md:justify-start md:rounded-lg md:px-3',
    isActive
      ? 'text-emerald-400 md:bg-slate-800'
      : 'text-slate-400 hover:text-slate-200 md:hover:bg-slate-800/60',
  ].join(' ')
}

export function AppLayout() {
  useHydrateActiveUsername()
  const { username, rating } = useActiveProfile(db)

  return (
    <div className="flex min-h-screen flex-col bg-slate-900 text-slate-100 md:flex-row">
      {/* Desktop: persistent left sidebar. */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-slate-800 p-4 md:flex">
        <span className="mb-6 text-lg font-semibold text-emerald-400">Chess X-Ray</span>
        <nav className="flex flex-col gap-1" aria-label="Main">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} className={navLinkClassName}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2 pt-4">
          {username && <SyncControl username={username} variant="block" />}
          {username && <ProfileMenu username={username} rating={rating} variant="block" />}
        </div>
      </aside>

      {/* Mobile: slim top bar with app name + sync icon + profile chip. */}
      <header className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-2 md:hidden">
        <span className="text-lg font-semibold text-emerald-400">Chess X-Ray</span>
        <div className="flex items-center gap-1">
          {username && <SyncControl username={username} variant="icon" />}
          {username && <ProfileMenu username={username} rating={rating} variant="chip" />}
        </div>
      </header>

      <main className="flex-1 pt-4 md:pt-6">
        <Outlet />
      </main>

      {/* Mobile: bottom tab bar. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 flex border-t border-slate-800 bg-slate-900 md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} className={navLinkClassName}>
            {item.label}
          </NavLink>
        ))}
      </nav>

      {/* Spacer so content isn't hidden behind the fixed mobile tab bar. */}
      <div className="h-14 md:hidden" aria-hidden="true" />
    </div>
  )
}
