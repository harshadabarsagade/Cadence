import {
  BarChart2,
  CheckSquare,
  type LucideIcon,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react"

export type NavItem = {
  icon: LucideIcon
  title: string
  path: "/dashboard" | "/tasks" | "/insights" | "/assistant" | "/settings"
}

export const CADENCE_NAV_ITEMS: NavItem[] = [
  { icon: Sun, title: "Today", path: "/dashboard" },
  { icon: CheckSquare, title: "Tasks", path: "/tasks" },
  { icon: BarChart2, title: "Insights", path: "/insights" },
  { icon: Sparkles, title: "Assistant", path: "/assistant" },
  { icon: Settings, title: "Settings", path: "/settings" },
]
