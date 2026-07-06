import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TrendsSection } from './TrendsSection'
import type { LeakTrend } from './useLeakTrends'

describe('TrendsSection', () => {
  it('renders nothing when there are no reported leaks', () => {
    const { container } = render(<TrendsSection trends={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the "keep playing" unlock message when no leak has 3+ buckets', () => {
    const trends: LeakTrend[] = [
      {
        leakType: 'fast-move-blunders',
        buckets: [
          { bucketStartDate: 1000, rate: 2 },
          { bucketStartDate: 2000, rate: 1.5 },
        ],
      },
    ]
    render(<TrendsSection trends={trends} />)
    expect(screen.getByText(/keep playing — trends unlock at 30 games/i)).toBeInTheDocument()
  })

  it('renders a direction annotation as text (not color-only) once a leak has 3+ buckets', () => {
    const trends: LeakTrend[] = [
      {
        leakType: 'fast-move-blunders',
        buckets: [
          { bucketStartDate: 1000, rate: 2 },
          { bucketStartDate: 2000, rate: 1.5 },
          { bucketStartDate: 3000, rate: 1 },
        ],
      },
    ]
    render(<TrendsSection trends={trends} />)
    expect(screen.getByText('Fast-move blunders')).toBeInTheDocument()
    expect(screen.getByText(/improving/i)).toBeInTheDocument()
    expect(screen.getByText(/1\.0 per game/i)).toBeInTheDocument()
  })

  it('renders "worsening" as plain text when the rate rises', () => {
    const trends: LeakTrend[] = [
      {
        leakType: 'hanging-pieces',
        buckets: [
          { bucketStartDate: 1000, rate: 0.5 },
          { bucketStartDate: 2000, rate: 1 },
          { bucketStartDate: 3000, rate: 1.5 },
        ],
      },
    ]
    render(<TrendsSection trends={trends} />)
    expect(screen.getByText(/worsening/i)).toBeInTheDocument()
  })

  it('renders "steady" as plain text when the rate barely changes', () => {
    const trends: LeakTrend[] = [
      {
        leakType: 'tilt',
        buckets: [
          { bucketStartDate: 1000, rate: 1 },
          { bucketStartDate: 2000, rate: 1 },
          { bucketStartDate: 3000, rate: 0.99 },
        ],
      },
    ]
    render(<TrendsSection trends={trends} />)
    expect(screen.getByText(/steady/i)).toBeInTheDocument()
  })

  it('omits a leak row entirely when it has fewer than 3 buckets, even alongside an unlocked one', () => {
    const trends: LeakTrend[] = [
      {
        leakType: 'fast-move-blunders',
        buckets: [
          { bucketStartDate: 1000, rate: 2 },
          { bucketStartDate: 2000, rate: 1.5 },
          { bucketStartDate: 3000, rate: 1 },
        ],
      },
      {
        leakType: 'hanging-pieces',
        buckets: [{ bucketStartDate: 3000, rate: 1 }],
      },
    ]
    render(<TrendsSection trends={trends} />)
    expect(screen.getByText('Fast-move blunders')).toBeInTheDocument()
    expect(screen.queryByText('Hanging pieces')).not.toBeInTheDocument()
  })
})
