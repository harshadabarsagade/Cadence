import { createFileRoute, redirect } from "@tanstack/react-router"

import { LandingPage } from "@/components/Landing/LandingPage"
import { isLoggedIn } from "@/hooks/useAuth"
import { loadOnboardingDraft } from "@/hooks/useProfile"

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    if (isLoggedIn()) {
      const draft = loadOnboardingDraft()
      if (draft) {
        throw redirect({ to: "/onboarding" })
      }
      throw redirect({ to: "/today" })
    }
  },
  component: LandingPage,
  head: () => ({
    meta: [{ title: "Cadence — Calm, capacity-aware planning" }],
  }),
})
