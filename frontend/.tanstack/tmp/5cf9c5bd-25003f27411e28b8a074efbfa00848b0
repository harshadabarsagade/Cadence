import { createFileRoute, Link as RouterLink } from "@tanstack/react-router"
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Mic,
  MicOff,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react"
import { useMemo, useState } from "react"
import { toast } from "sonner"

import type { ProjectPublic, TaskPublic } from "@/client"
import { VoiceAgentBar } from "@/components/Assistant/VoiceAgentBar"
import {
  formatDueDate,
  formatEstimate,
  PriorityBadge,
  STATUS_META,
} from "@/components/Tasks/PriorityBadge"
import { QuickCreateTaskDialog } from "@/components/Tasks/QuickCreateTaskDialog"
import { TaskDrawer } from "@/components/Tasks/TaskDrawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useParseTask } from "@/hooks/useAssistant"
import useAuth from "@/hooks/useAuth"
import { useSpeechInput } from "@/hooks/useSpeechInput"
import {
  type TaskPriorityValue,
  type TaskStatusValue,
  useCompleteTask,
  useCreateTask,
  useDeleteTask,
  useProjects,
  useStartTask,
  useTasks,
} from "@/hooks/useTasks"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/_layout/dashboard")({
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

function buildNextBestReasons(task: TaskPublic): string[] {
  const reasons: string[] = []
  if (task.status === "in_progress") {
    reasons.push("Already in progress — finishing it clears active context.")
  }
  if (task.priority === "urgent" || task.priority === "high") {
    reasons.push(`Marked ${task.priority} priority in your queue.`)
  }
  if (task.due_date) {
    reasons.push(`Due ${formatDueDate(task.due_date)}.`)
  }
  if (reasons.length === 0) {
    reasons.push(
      `Fits cleanly into a ${formatEstimate(task.estimated_minutes)} focus block.`,
    )
  }
  return reasons
}

function TodayPage() {
  const { user: currentUser } = useAuth()
  const [newTaskOpen, setNewTaskOpen] = useState(false)
  const [quickText, setQuickText] = useState("")
  const [drawerTask, setDrawerTask] = useState<TaskPublic | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const { data: tasksData, isLoading } = useTasks({ page_size: 100 })
  const { data: projectsData } = useProjects()
  const startTask = useStartTask()
  const completeTask = useCompleteTask()
  const deleteTask = useDeleteTask()
  const parseTask = useParseTask()
  const createTask = useCreateTask()

  const {
    isSupported: speechSupported,
    isListening,
    start: startListening,
    stop: stopListening,
  } = useSpeechInput({
    onTranscriptChange: (text) => setQuickText(text),
  })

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
          if (a.status === "in_progress" && b.status !== "in_progress")
            return -1
          if (b.status === "in_progress" && a.status !== "in_progress") return 1
          const rankDiff =
            (PRIORITY_RANK[(b.priority as TaskPriorityValue) ?? "medium"] ??
              2) -
            (PRIORITY_RANK[(a.priority as TaskPriorityValue) ?? "medium"] ?? 2)
          if (rankDiff !== 0) return rankDiff
          return 0
        }),
    [allTasks],
  )

  const { fitsToday, atRiskTasks, plannedMinutes } = useMemo(() => {
    const fits: TaskPublic[] = []
    const risk: TaskPublic[] = []
    let running = 0
    for (const task of activeTasks) {
      const est = task.estimated_minutes ?? 30
      if (running + est <= DAILY_CAPACITY_MINUTES || fits.length === 0) {
        fits.push(task)
      } else {
        risk.push(task)
      }
      running += est
    }
    return { fitsToday: fits, atRiskTasks: risk, plannedMinutes: running }
  }, [activeTasks])

  const capacityPercent = Math.min(
    100,
    Math.round((plannedMinutes / DAILY_CAPACITY_MINUTES) * 100),
  )
  const overCapacity = plannedMinutes > DAILY_CAPACITY_MINUTES
  const overflowMinutes = Math.max(0, plannedMinutes - DAILY_CAPACITY_MINUTES)
  const remainingMinutes = Math.max(0, DAILY_CAPACITY_MINUTES - plannedMinutes)

  const nextBestTask = activeTasks[0] ?? null
  const nextBestReasons = nextBestTask ? buildNextBestReasons(nextBestTask) : []

  const openEditDrawer = (task: TaskPublic) => {
    setDrawerTask(task)
    setDrawerOpen(true)
  }

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const text = quickText.trim()
    if (!text) return
    try {
      const parsed = await parseTask.mutateAsync(text)
      await createTask.mutateAsync({
        title: parsed.title,
        estimated_minutes: parsed.estimated_minutes ?? 30,
        priority: parsed.priority,
        due_date: parsed.due_date,
      })
      setQuickText("")
      toast.success("Task added to today's queue")
    } catch {
      // handled by mutation hooks
    }
  }

  const renderTaskRow = (task: TaskPublic, isAtRisk = false) => {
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
                isAtRisk ? "bg-amber-500" : statusMeta.dotClass,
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
          {task.status !== "in_progress" && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Start task"
              onClick={() => startTask.mutate(task.id)}
              disabled={startTask.isPending}
              title="Start"
            >
              <Play className="size-3.5" strokeWidth={1.5} />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Complete task"
            onClick={() => completeTask.mutate(task.id)}
            disabled={completeTask.isPending}
            title="Mark done"
          >
            <CheckCircle2 className="size-3.5" strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Edit task"
            onClick={() => openEditDrawer(task)}
            title="Edit"
          >
            <Pencil className="size-3.5" strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Delete task"
            onClick={() => deleteTask.mutate(task.id)}
            disabled={deleteTask.isPending}
            title="Delete"
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3.5" strokeWidth={1.5} />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <img
              src="/images/logo-icon-smartassistant-webflow-template.png"
              alt="Cadence"
              className="size-4 rounded-sm object-contain"
            />
            <span>{formatTodayDate()}</span>
          </div>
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

      <VoiceAgentBar />

      <form
        onSubmit={handleQuickAdd}
        className="flex items-center gap-2 rounded-[12px] border border-border bg-card p-2 shadow-xs"
      >
        <Input
          value={quickText}
          onChange={(e) => setQuickText(e.target.value)}
          placeholder='Quick add by text or voice (e.g. "Review API PR 30m high tomorrow")'
          className="border-0 bg-transparent shadow-none focus-visible:ring-0"
        />
        {speechSupported && (
          <Button
            type="button"
            variant={isListening ? "destructive" : "ghost"}
            size="icon-sm"
            aria-label={isListening ? "Stop voice input" : "Start voice input"}
            onClick={() => (isListening ? stopListening() : startListening())}
            title={isListening ? "Stop listening" : "Voice input"}
          >
            {isListening ? (
              <MicOff className="size-4" strokeWidth={1.5} />
            ) : (
              <Mic className="size-4" strokeWidth={1.5} />
            )}
          </Button>
        )}
        <Button
          type="submit"
          size="sm"
          disabled={
            !quickText.trim() || parseTask.isPending || createTask.isPending
          }
          className="rounded-[8px]"
        >
          <Plus className="size-4" strokeWidth={1.5} />
          <span>Add</span>
        </Button>
      </form>

      <section
        aria-label="Daily capacity"
        className="rounded-[12px] border border-border bg-card p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium text-foreground">
            Today&apos;s capacity
          </span>
          <div className="flex items-center gap-3 tabular-nums">
            <span
              className={cn(
                overCapacity
                  ? "text-destructive font-medium"
                  : "text-muted-foreground",
              )}
            >
              {plannedMinutes} min / {DAILY_CAPACITY_MINUTES} min planned
            </span>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-medium",
                overCapacity
                  ? "bg-destructive/10 text-destructive"
                  : "bg-accent-soft text-primary",
              )}
            >
              {overCapacity
                ? `+${overflowMinutes}m overflow`
                : `${remainingMinutes}m open`}
            </span>
          </div>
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
          <div className="space-y-4">
            <section className="rounded-[12px] border border-border bg-card divide-y divide-border">
              <div className="flex items-center justify-between px-5 py-3.5">
                <h2 className="text-sm font-medium text-foreground">
                  Fits today ({fitsToday.length})
                </h2>
                <RouterLink
                  to="/tasks"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  All tasks
                  <ArrowRight className="size-3" />
                </RouterLink>
              </div>
              {fitsToday.map((task) => renderTaskRow(task, false))}
            </section>

            {atRiskTasks.length > 0 && (
              <section className="rounded-[12px] border border-amber-500/30 bg-card divide-y divide-border">
                <div className="flex items-center justify-between px-5 py-3.5">
                  <div className="flex items-center gap-2 text-sm font-medium text-amber-700">
                    <AlertTriangle className="size-4" strokeWidth={1.5} />
                    <span>At risk — over capacity ({atRiskTasks.length})</span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    +{overflowMinutes}m
                  </span>
                </div>
                {atRiskTasks.map((task) => renderTaskRow(task, true))}
              </section>
            )}
          </div>
        )}

        <aside className="space-y-4">
          <div className="rounded-[12px] border border-border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" strokeWidth={1.5} />
                <h2 className="text-sm font-medium text-foreground">
                  Next best action
                </h2>
              </div>
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-primary">
                Planner
              </span>
            </div>
            {nextBestTask ? (
              <div className="space-y-3">
                <p className="text-base font-medium text-foreground leading-snug">
                  {nextBestTask.title}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <PriorityBadge priority={nextBestTask.priority} />
                  <span className="tabular-nums">
                    {formatEstimate(nextBestTask.estimated_minutes)}
                  </span>
                  {nextBestTask.due_date && (
                    <span className="tabular-nums">
                      Due {formatDueDate(nextBestTask.due_date)}
                    </span>
                  )}
                </div>
                <ul className="space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground">
                  {nextBestReasons.map((reason) => (
                    <li key={reason} className="flex items-start gap-2">
                      <span className="mt-1.5 size-1 rounded-full bg-primary shrink-0" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center gap-2 pt-1">
                  {nextBestTask.status !== "in_progress" ? (
                    <Button
                      type="button"
                      size="sm"
                      className="flex-1 rounded-[8px]"
                      onClick={() => startTask.mutate(nextBestTask.id)}
                      disabled={startTask.isPending}
                    >
                      <Play className="size-3.5" strokeWidth={1.5} />
                      <span>Start focus</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      className="flex-1 rounded-[8px]"
                      onClick={() => completeTask.mutate(nextBestTask.id)}
                      disabled={completeTask.isPending}
                    >
                      <CheckCircle2 className="size-3.5" strokeWidth={1.5} />
                      <span>Mark done</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-[8px]"
                    onClick={() => openEditDrawer(nextBestTask)}
                  >
                    Details
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No pending tasks. Enjoy the clear space or add something new.
              </p>
            )}
          </div>
        </aside>
      </div>

      <QuickCreateTaskDialog open={newTaskOpen} onOpenChange={setNewTaskOpen} />
      <TaskDrawer
        task={drawerTask}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </div>
  )
}
