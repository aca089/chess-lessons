import { NavLink, Outlet } from 'react-router-dom'

const NAV_ITEMS = [
  { to: '/', label: 'Start', end: true },
  { to: '/analyze', label: 'Analyze' },
  { to: '/report', label: 'Report' },
  { to: '/drills', label: 'Drills' },
] as const

function navLinkClassName({ isActive }: { isActive: boolean }): string {
  return [
    'flex flex-1 items-center justify-center py-2 text-sm font-medium transition-colors md:flex-none md:px-4',
    isActive
      ? 'text-emerald-400'
      : 'text-slate-400 hover:text-slate-200',
  ].join(' ')
}

/**
 * App shell: top nav on desktop (>=768px), bottom tab bar on mobile.
 * Single-column content, max-width container centered on wide viewports.
 */
export function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-900 text-slate-100">
      <header className="hidden border-b border-slate-800 md:block">
        <nav className="mx-auto flex w-full max-w-screen-md items-center gap-2 px-4 py-3">
          <span className="mr-4 text-lg font-semibold text-emerald-400">
            Chess Leak Finder
          </span>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : undefined}
              className={navLinkClassName}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="flex-1 pt-4 md:pt-6">
        <Outlet />
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-10 flex border-t border-slate-800 bg-slate-900 md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={'end' in item ? item.end : undefined}
            className={navLinkClassName}
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      {/* Spacer so content isn't hidden behind the fixed mobile tab bar. */}
      <div className="h-14 md:hidden" aria-hidden="true" />
    </div>
  )
}
