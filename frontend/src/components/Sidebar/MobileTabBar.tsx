import { Link as RouterLink, useRouterState } from "@tanstack/react-router"
import { cn } from "@/lib/utils"
import { CADENCE_NAV_ITEMS } from "./navItems"

export function MobileTabBar() {
  const router = useRouterState()
  const currentPath = router.location.pathname

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur-xs md:hidden"
    >
      <ul className="grid grid-cols-5 h-16 px-1">
        {CADENCE_NAV_ITEMS.map((item) => {
          const isActive =
            currentPath === item.path || currentPath.startsWith(`${item.path}/`)

          return (
            <li key={item.path} className="flex">
              <RouterLink
                to={item.path}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-1 flex-col items-center justify-center gap-1 rounded-[8px] my-1 mx-0.5 text-[11px] font-medium transition-colors duration-150",
                  isActive
                    ? "bg-accent-soft text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <item.icon className="size-4" strokeWidth={1.5} />
                <span className="truncate max-w-full px-1">{item.title}</span>
              </RouterLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
