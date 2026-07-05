// Onboarding screen: username entry and game import.
// Populated by T006 (onboarding screen and game import).
import { Screen } from '../../app/Screen'

export default function OnboardScreen() {
  return (
    <Screen title="Start">
      <h1 className="text-xl font-semibold">Start</h1>
      <p className="mt-2 text-slate-400">
        Enter your Chess.com username to begin. (Placeholder — T006)
      </p>
    </Screen>
  )
}
