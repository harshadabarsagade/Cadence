import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router"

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
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const isDashboardRoute = pathname === "/dashboard"

  if (isDashboardRoute) {
    return (
      <div key={pathname} className="cadence-tab-enter">
        <Outlet />
      </div>
    )
  }

  return (
    <StitchAppShell>
      <div key={pathname} className="cadence-tab-enter">
        <Outlet />
      </div>
    </StitchAppShell>
  )
}
