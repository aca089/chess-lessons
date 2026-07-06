import { createBrowserRouter } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { RequireProfile } from './RequireProfile'
import { RootRoute } from './RootRoute'
import AnalyzeScreen from '../features/analyze'
import ReportScreen from '../features/report'
import LeakDetailScreen from '../features/report/detail'
import DrillsScreen from '../features/drills'

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      // "/" is an entry state, not a nav destination (T035): renders
      // onboarding when no profile is active, otherwise redirects to
      // /report or /analyze (see RootRoute for the exact policy).
      { path: '/', element: <RootRoute /> },
      {
        path: '/analyze',
        element: (
          <RequireProfile>
            <AnalyzeScreen />
          </RequireProfile>
        ),
      },
      {
        path: '/report',
        element: (
          <RequireProfile>
            <ReportScreen />
          </RequireProfile>
        ),
      },
      {
        path: '/report/:leakType',
        element: (
          <RequireProfile>
            <LeakDetailScreen />
          </RequireProfile>
        ),
      },
      {
        path: '/drills',
        element: (
          <RequireProfile>
            <DrillsScreen />
          </RequireProfile>
        ),
      },
    ],
  },
])
