import { createFileRoute, redirect } from "@tanstack/react-router"

export const Route = createFileRoute("/_layout/today")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" })
  },
})
