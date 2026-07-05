import { createBrowserRouter } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import OnboardScreen from '../features/onboard'
import AnalyzeScreen from '../features/analyze'
import ReportScreen from '../features/report'
import LeakDetailScreen from '../features/report/detail'
import DrillsScreen from '../features/drills'

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <OnboardScreen /> },
      { path: '/analyze', element: <AnalyzeScreen /> },
      { path: '/report', element: <ReportScreen /> },
      { path: '/report/:leakType', element: <LeakDetailScreen /> },
      { path: '/drills', element: <DrillsScreen /> },
    ],
  },
])
