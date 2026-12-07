import { createFileRoute, Link as RouterLink } from "@tanstack/react-router"
import {
  ArrowRight,
  CheckCircle2,
  Pencil,
  Play,
  Plus,
  Sun,
  Trash2,
} from "lucide-react"
import { useMemo, useState } from "react"

import type { ProjectPublic, TaskPublic } from "@/client"
import {
  formatDueDate,
  formatEstimate,
  PriorityBadge,
  STATUS_META,
} from "@/components/Tasks/PriorityBadge"
import { QuickCreateTaskDialog } from "@/components/Tasks/QuickCreateTaskDialog"
import { TaskDrawer } from "@/components/Tasks/TaskDrawer"
import { Button } from "@/components/ui/button"
import useAuth from "@/hooks/useAuth"
import {
  type TaskPriorityValue,
  type TaskStatusValue,
  useCompleteTask,
  useDeleteTask,
  useProjects,
  useStartTask,
  useTasks,
} from "@/hooks/useTasks"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_layout/today")({
  component: TodayPage,
  head: () => ({
    meta: [
      {
        title: "Today - Cadence",
      },
    ],
  }),
})

const DAILY_CAPACITY_MINUTES = 360
const PRIORITY_RANK: Record<TaskPriorityValue, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return "Good morning"
  if (hour < 17) return "Good afternoon"
  return "Good evening"
}

function formatTodayDate(): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date())
}

function TodayPage() {
  const { user: currentUser } = useAuth()
  const [newTaskOpen, setNewTaskOpen] = useState(false)
  const [drawerTask, setDrawerTask] = useState<TaskPublic | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const { data: tasksData, isLoading } = useTasks({ page_size: 100 })
  const { data: projectsData } = useProjects()
  const startTask = useStartTask()
  const completeTask = useCompleteTask()
  const deleteTask = useDeleteTask()

  const firstName = currentUser?.full_name?.split(" ")[0]

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectPublic>()
    for (const p of projectsData?.data ?? []) {
      map.set(p.id, p)
    }
    return map
  }, [projectsData])

  const allTasks = tasksData?.data ?? []
  const activeTasks = useMemo(
    () =>
      allTasks
        .filter((t) => t.status !== "done")
        .sort((a, b) => {
          const rankDiff =
            (PRIORITY_RANK[(b.priority as TaskPriorityValue) ?? "medium"] ??
              2) -
            (PRIORITY_RANK[(a.priority as TaskPriorityValue) ?? "medium"] ?? 2)
          if (rankDiff !== 0) return rankDiff
          if (a.status === "in_progress" && b.status !== "in_progress")
            return -1
          if (b.status === "in_progress" && a.status !== "in_progress") return 1
          return 0
        }),
    [allTasks],
  )

  const plannedMinutes = useMemo(
    () =>
      activeTasks.reduce(
        (sum, task) => sum + (task.estimated_minutes ?? 30),
        0,
      ),
    [activeTasks],
  )

  const capacityPercent = Math.min(
    100,
    Math.round((plannedMinutes / DAILY_CAPACITY_MINUTES) * 100),
  )
  const overCapacity = plannedMinutes > DAILY_CAPACITY_MINUTES

  const nextBestTask = activeTasks[0] ?? null

  const openEditDrawer = (task: TaskPublic) => {
    setDrawerTask(task)
    setDrawerOpen(true)
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{formatTodayDate()}</p>
          <h1 className="font-serif text-[32px] md:text-[40px] leading-tight tracking-tight text-foreground">
            {getGreeting()}
            {firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        <Button
          type="button"
          onClick={() => setNewTaskOpen(true)}
          className="rounded-[8px] self-start sm:self-auto"
        >
          <Plus className="size-4" strokeWidth={1.5} />
          <span>New task</span>
        </Button>
      </header>

      <section
        aria-label="Daily capacity"
        className="rounded-[12px] border border-border bg-card p-5 space-y-3"
      >
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-foreground">
            Today&apos;s capacity
          </span>
          <span
            className={cn(
              "tabular-nums",
              overCapacity
                ? "text-destructive font-medium"
                : "text-muted-foreground",
            )}
          >
            {plannedMinutes} min / {DAILY_CAPACITY_MINUTES} min planned
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-200",
              overCapacity ? "bg-destructive" : "bg-primary",
            )}
            style={{ width: `${capacityPercent}%` }}
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        {isLoading ? (
          <section className="rounded-[12px] border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Loading today&apos;s plan...
          </section>
        ) : activeTasks.length === 0 ? (
          <section className="rounded-[12px] border border-border bg-card p-8 flex flex-col items-center justify-center text-center min-h-[260px]">
            <div className="mb-4 flex size-10 items-center justify-center rounded-[8px] bg-accent-soft text-primary">
              <Sun className="size-5" strokeWidth={1.5} />
            </div>
            <h2 className="text-base font-medium text-foreground">
              Your day is open
            </h2>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Add tasks with time estimates to see what fits comfortably within
              today&apos;s available capacity.
            </p>
            <Button
              type="button"
              onClick={() => setNewTaskOpen(true)}
              className="mt-5 rounded-[8px]"
            >
              <Plus className="size-4" strokeWidth={1.5} />
              <span>New task</span>
            </Button>
          </section>
        ) : (
          <section className="rounded-[12px] border border-border bg-card divide-y divide-border">
            <div className="flex items-center justify-between px-5 py-3.5">
              <h2 className="text-sm font-medium text-foreground">
                Active queue ({activeTasks.length})
              </h2>
              <RouterLink
                to="/tasks"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                All tasks
                <ArrowRight className="size-3" />
              </RouterLink>
            </div>
            {activeTasks.map((task) => {
              const project = task.project_id
                ? projectMap.get(task.project_id)
                : undefined
              const statusKey = (task.status ?? "todo") as TaskStatusValue
              const statusMeta = STATUS_META[statusKey] ?? STATUS_META.todo
              return (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-muted/30 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          "size-2 rounded-full shrink-0",
                          statusMeta.dotClass,
                        )}
                      />
                      <button
                        type="button"
                        onClick={() => openEditDrawer(task)}
                        className="truncate text-left text-sm font-medium text-foreground hover:text-primary transition-colors"
                      >
                        {task.title}
                      </button>
                      <PriorityBadge priority={task.priority} />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pl-4.5 text-xs text-muted-foreground">
                      {project && <span>{project.name}</span>}
                      <span className="tabular-nums">
                        {formatEstimate(task.estimated_minutes)}
                      </span>
                      {task.due_date && (
                        <span className="tabular-nums">
                          Due {formatDueDate(task.due_date)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {task.status === "todo" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => startTask.mutate(task.id)}
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-primary"
                      >
                        <Play className="size-3.5" />
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => completeTask.mutate(task.id)}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-primary"
                    >
                      <CheckCircle2 className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => openEditDrawer(task)}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteTask.mutate(task.id)}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              )
            })}
          </section>
        )}

        <aside className="rounded-[12px] border border-border bg-card p-5 space-y-3 h-fit">
          <h2 className="text-sm font-medium text-foreground">
            Next best action
          </h2>
          {nextBestTask ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <PriorityBadge priority={nextBestTask.priority} />
                <p className="text-sm font-medium text-foreground">
                  {nextBestTask.title}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Highest-priority active task
                  {nextBestTask.estimated_minutes
                    ? ` (${formatEstimate(nextBestTask.estimated_minutes)})`
                    : ""}
                  {nextBestTask.due_date
                    ? ` · due ${formatDueDate(nextBestTask.due_date)}`
                    : ""}
                  .
                </p>
              </div>
              <div className="flex items-center gap-2">
                {nextBestTask.status === "todo" ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => startTask.mutate(nextBestTask.id)}
                    className="rounded-[8px] text-xs"
                  >
                    <Play className="size-3.5" />
                    Start now
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => completeTask.mutate(nextBestTask.id)}
                    className="rounded-[8px] text-xs"
                  >
                    <CheckCircle2 className="size-3.5" />
                    Complete
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openEditDrawer(nextBestTask)}
                  className="rounded-[8px] text-xs"
                >
                  Details
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground leading-relaxed">
              Once you have tasks scheduled for today, Cadence will highlight
              the highest-leverage task to start with and explain why.
            </p>
          )}
        </aside>
      </div>

      <QuickCreateTaskDialog open={newTaskOpen} onOpenChange={setNewTaskOpen} />
      <TaskDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        task={drawerTask}
      />
    </div>
  )
}
