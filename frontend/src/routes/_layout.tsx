import {
  createFileRoute,
  Outlet,
  useRouterState,
} from "@tanstack/react-router"

import { StitchAppShell } from "@/components/StitchAppShell"
import { isLoggedIn } from "@/hooks/useAuth"

export const Route = createFileRoute("/_layout")({
  component: Layout,
  beforeLoad: async () => {
    if (!isLoggedIn()) {
      window.location.replace("/")
    }
  },
})

function Layout() {
  const isDashboardRoute = useRouterState({
    select: (state) => state.location.pathname === "/dashboard",
  })

  if (isDashboardRoute) {
    return <Outlet />
  }

  return (
    <StitchAppShell>
      <Outlet />
    </StitchAppShell>
  )
}
