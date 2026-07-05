// Leak report screen.
// Populated by T013 (leak report screen) and T014 (leak detail).
import { Screen } from '../../app/Screen'

export default function ReportScreen() {
  return (
    <Screen title="Report">
      <h1 className="text-xl font-semibold">Report</h1>
      <p className="mt-2 text-slate-400">
        Your leak report will appear here. (Placeholder — T013)
      </p>
    </Screen>
  )
}
