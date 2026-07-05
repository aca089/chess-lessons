import { createBrowserRouter } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import OnboardScreen from '../features/onboard'
import AnalyzeScreen from '../features/analyze'
import ReportScreen from '../features/report'
import DrillsScreen from '../features/drills'

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <OnboardScreen /> },
      { path: '/analyze', element: <AnalyzeScreen /> },
      { path: '/report', element: <ReportScreen /> },
      { path: '/drills', element: <DrillsScreen /> },
    ],
  },
])
