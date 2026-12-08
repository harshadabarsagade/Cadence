import { createFileRoute } from "@tanstack/react-router"

import { DashboardPage } from "@/components/Dashboard/DashboardPage"

export const Route = createFileRoute("/_layout/dashboard")({
  component: DashboardPage,
  head: () => ({
    meta: [
      {
        title: "Cadence",
      },
    ],
  }),
})
