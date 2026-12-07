import type { TaskPriorityValue, TaskStatusValue } from "@/hooks/useTasks"
import { cn } from "@/lib/utils"

export const PRIORITY_META: Record<
  TaskPriorityValue,
  { label: string; dotClass: string; badgeClass: string }
> = {
  urgent: {
    label: "Urgent",
    dotClass: "bg-destructive",
    badgeClass: "border-destructive/30 bg-destructive/10 text-destructive",
  },
  high: {
    label: "High",
    dotClass: "bg-priority-high",
    badgeClass:
      "border-priority-high/30 bg-priority-high/10 text-priority-high",
  },
  medium: {
    label: "Medium",
    dotClass: "bg-priority-medium",
    badgeClass:
      "border-priority-medium/30 bg-priority-medium/10 text-priority-medium",
  },
  low: {
    label: "Low",
    dotClass: "bg-priority-low",
    badgeClass: "border-priority-low/30 bg-priority-low/10 text-priority-low",
  },
}

export const PRIORITY_OPTIONS: TaskPriorityValue[] = [
  "urgent",
  "high",
  "medium",
  "low",
]

export const STATUS_META: Record<
  TaskStatusValue,
  { label: string; dotClass: string }
> = {
  todo: { label: "To do", dotClass: "bg-muted-foreground" },
  in_progress: { label: "In progress", dotClass: "bg-primary" },
  done: { label: "Done", dotClass: "bg-emerald-600" },
}

export function PriorityBadge({
  priority,
  className,
}: {
  priority?: string | null
  className?: string
}) {
  const key = (priority ?? "medium") as TaskPriorityValue
  const meta = PRIORITY_META[key] ?? PRIORITY_META.medium

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-xs font-medium",
        meta.badgeClass,
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full shrink-0", meta.dotClass)} />
      <span>{meta.label}</span>
    </span>
  )
}

export function formatDueDate(dueDate?: string | null): string {
  if (!dueDate) return "—"
  const date = new Date(dueDate)
  if (Number.isNaN(date.getTime())) return "—"
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(date)
}

export function toDateInputValue(dueDate?: string | null): string {
  if (!dueDate) return ""
  const date = new Date(dueDate)
  if (Number.isNaN(date.getTime())) return ""
  return date.toISOString().slice(0, 10)
}

export function formatEstimate(minutes?: number | null): string {
  if (!minutes) return "—"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
}
