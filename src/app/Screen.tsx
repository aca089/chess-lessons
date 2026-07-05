import { useEffect, type ReactNode } from 'react'

interface ScreenProps {
  title: string
  children: ReactNode
}

/**
 * Shared per-screen layout: sets the document title and applies safe-area
 * padding (for notches / home indicators on mobile) plus the responsive
 * content container. Bottom tab bar / top nav live in the outer AppLayout;
 * this only wraps the screen's own content area.
 */
export function Screen({ title, children }: ScreenProps) {
  useEffect(() => {
    document.title = `${title} · Chess Leak Finder`
  }, [title])

  return (
    <div
      className="mx-auto w-full max-w-screen-md px-4 pb-4"
      style={{
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
      }}
    >
      {children}
    </div>
  )
}
