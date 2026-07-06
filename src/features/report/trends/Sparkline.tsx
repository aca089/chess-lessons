// Hand-rolled SVG sparkline (no charting library — ADR guardrail: no new deps
// without an ADR, and the task's own Context note asks for exactly this).
// Purely decorative: every value it plots is also rendered as text nearby
// (TrendRow below), so this component itself carries no `aria-hidden`-exempt
// information — color/shape alone never carries meaning here (this task's
// accessibility acceptance criterion).
import type { TrendBucket } from '../../../lib/diagnosis'

const WIDTH = 120
const HEIGHT = 32
const PADDING = 3

export function Sparkline({ buckets }: { buckets: TrendBucket[] }) {
  if (buckets.length === 0) return null

  const rates = buckets.map((b) => b.rate)
  const max = Math.max(...rates, 0.0001) // avoid divide-by-zero when every bucket is 0
  const min = 0 // rates are never negative; anchoring at 0 keeps the baseline meaningful

  const stepX = buckets.length > 1 ? (WIDTH - PADDING * 2) / (buckets.length - 1) : 0
  const points = rates.map((rate, i) => {
    const x = PADDING + i * stepX
    const normalized = (rate - min) / (max - min)
    const y = HEIGHT - PADDING - normalized * (HEIGHT - PADDING * 2)
    return `${x},${y}`
  })

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      role="presentation"
      aria-hidden="true"
      className="shrink-0"
    >
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
