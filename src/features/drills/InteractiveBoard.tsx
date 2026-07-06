// Interactive board for the drill screen: layers drag/tap move input on top
// of react-chessboard. The shared `Board` (src/features/shared/Board.tsx,
// owned by T014) is presentation-only by design ("no onPieceDrop/state here
// … T016 reuses this for interactive play by layering its own drag handlers
// on top via props, without this module needing to change" — Board.tsx's own
// doc comment) so this wrapper talks to `Chessboard` directly rather than
// editing Board.tsx (out of this task's `## Files` scope). Visual styling
// (container sizing, highlight color) mirrors Board.tsx for consistency.
import { useEffect, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import type { CustomSquareStyles, Square } from 'react-chessboard/dist/chessboard/types'

export interface InteractiveBoardProps {
  fen: string
  orientation: 'white' | 'black'
  /** Square to highlight for the "hint" action (the piece that should move). */
  hintSquare?: string
  /** Square that just received a wrong attempt — briefly shaken/highlighted by the caller. */
  shakeSquare?: string
  /** Called with a SAN-derived from/to/promotion attempt. Return true to accept (board updates via `fen` prop), false to snap back. */
  onUserMove: (from: string, to: string, promotion?: string) => boolean
  widthPx?: number
}

const HINT_COLOR = 'rgba(250, 204, 21, 0.45)' // amber, distinct from Board's default highlight
const SHAKE_COLOR = 'rgba(244, 63, 94, 0.45)' // rose, matches the report's "wrong move" color

/**
 * Draggable/tappable board for drill solving. Promotion always defaults to
 * queen (no promotion picker in MVP — drill lines from real games rarely
 * hinge on underpromotion, and this keeps touch input simple per the task's
 * "works at 375px with touch" criterion).
 */
export function InteractiveBoard({
  fen,
  orientation,
  hintSquare,
  shakeSquare,
  onUserMove,
  widthPx,
}: InteractiveBoardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [measuredWidth, setMeasuredWidth] = useState<number>(widthPx ?? 320)
  const [selected, setSelected] = useState<Square | undefined>(undefined)

  useEffect(() => {
    if (widthPx !== undefined) return
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setMeasuredWidth(Math.floor(entry.contentRect.width))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [widthPx])

  const customSquareStyles: CustomSquareStyles = {}
  if (hintSquare) {
    customSquareStyles[hintSquare as keyof CustomSquareStyles] = { background: HINT_COLOR }
  }
  if (shakeSquare) {
    customSquareStyles[shakeSquare as keyof CustomSquareStyles] = { background: SHAKE_COLOR }
  }
  if (selected) {
    customSquareStyles[selected] = {
      ...customSquareStyles[selected],
      boxShadow: 'inset 0 0 0 3px rgba(16, 185, 129, 0.8)',
    }
  }

  function handleDrop(sourceSquare: Square, targetSquare: Square): boolean {
    setSelected(undefined)
    return onUserMove(sourceSquare, targetSquare, 'q')
  }

  function handleSquareClick(square: Square) {
    if (selected && selected !== square) {
      const accepted = onUserMove(selected, square, 'q')
      setSelected(accepted ? undefined : square)
      return
    }
    setSelected(square)
  }

  return (
    <div ref={containerRef} className="mx-auto w-full max-w-md touch-manipulation">
      <Chessboard
        position={fen}
        arePiecesDraggable
        areArrowsAllowed={false}
        showBoardNotation
        boardOrientation={orientation}
        customSquareStyles={customSquareStyles}
        onPieceDrop={handleDrop}
        onSquareClick={handleSquareClick}
        boardWidth={widthPx ?? measuredWidth}
      />
    </div>
  )
}
