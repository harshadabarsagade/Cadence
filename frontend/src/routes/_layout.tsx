import {
  createFileRoute,
  Outlet,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router"
import { Plus, Search } from "lucide-react"
import { type CSSProperties, useState } from "react"

import { Logo } from "@/components/Common/Logo"
import AppSidebar from "@/components/Sidebar/AppSidebar"
import { MobileTabBar } from "@/components/Sidebar/MobileTabBar"
import { QuickCreateTaskDialog } from "@/components/Tasks/QuickCreateTaskDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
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
  const navigate = useNavigate()
  const isDashboardRoute = useRouterState({
    select: (state) => state.location.pathname === "/dashboard",
  })
  const [searchQuery, setSearchQuery] = useState("")
  const [newTaskOpen, setNewTaskOpen] = useState(false)

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchQuery.trim()
    navigate({
      to: "/tasks",
      search: q ? { q } : {},
    })
  }

  if (isDashboardRoute) {
    return <Outlet />
  }

  return (
    <SidebarProvider
      style={{ "--sidebar-width": "240px" } as CSSProperties}
      className="bg-background"
    >
      <AppSidebar />
      <SidebarInset className="bg-background min-h-svh flex flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 md:px-6 backdrop-blur-xs">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <SidebarTrigger
              className="hidden md:inline-flex -ml-1 text-muted-foreground hover:text-foreground"
              aria-label="Toggle sidebar"
            />
            <div className="md:hidden shrink-0">
              <Logo variant="icon" />
            </div>
            <search className="flex-1 max-w-sm">
              <form onSubmit={handleSearchSubmit} className="relative w-full">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
                  strokeWidth={1.5}
                />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search tasks..."
                  aria-label="Search tasks"
                  className="h-9 w-full rounded-[8px] border-border bg-card pl-8 text-sm placeholder:text-muted-foreground focus-visible:ring-ring"
                />
              </form>
            </search>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setNewTaskOpen(true)}
            className="h-9 shrink-0 rounded-[8px] px-3.5 text-sm font-medium"
          >
            <Plus className="size-4" strokeWidth={1.5} />
            <span>New task</span>
          </Button>
        </header>

        <main className="flex-1 px-4 py-6 pb-24 md:px-8 md:py-8 md:pb-10">
          <div className="mx-auto w-full max-w-[1120px]">
            <Outlet />
          </div>
        </main>
      </SidebarInset>

      <MobileTabBar />
      <QuickCreateTaskDialog open={newTaskOpen} onOpenChange={setNewTaskOpen} />
    </SidebarProvider>
  )
}
