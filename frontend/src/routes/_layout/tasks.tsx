import { createFileRoute } from "@tanstack/react-router"
import {
  CheckCircle2,
  CheckSquare,
  LayoutGrid,
  List,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react"
import { useMemo, useState } from "react"

import type { ProjectPublic, TaskPublic } from "@/client"
import {
  formatDueDate,
  formatEstimate,
  PRIORITY_META,
  PRIORITY_OPTIONS,
  PriorityBadge,
  STATUS_META,
} from "@/components/Tasks/PriorityBadge"
import { TaskDrawer } from "@/components/Tasks/TaskDrawer"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select"
import {
  type TaskPriorityValue,
  type TaskStatusValue,
  useCompleteTask,
  useDeleteTask,
  useProjects,
  useStartTask,
  useTasks,
  useUpdateTaskPriority,
} from "@/hooks/useTasks"
import { cn } from "@/lib/utils"

type TaskSearchParams = {
  q?: string
}

export const Route = createFileRoute("/_layout/tasks")({
  validateSearch: (search: Record<string, unknown>): TaskSearchParams => ({
    q: typeof search.q === "string" ? search.q : undefined,
  }),
  component: TasksPage,
  head: () => ({
    meta: [
      {
        title: "Tasks - Cadence",
      },
    ],
  }),
})

const STATUS_FILTERS: { label: string; value: TaskStatusValue | "all" }[] = [
  { label: "All", value: "all" },
  { label: "To do", value: "todo" },
  { label: "In progress", value: "in_progress" },
  { label: "Done", value: "done" },
]

const PRIORITY_FILTERS: { label: string; value: TaskPriorityValue | "all" }[] =
  [
    { label: "All priorities", value: "all" },
    { label: "Urgent", value: "urgent" },
    { label: "High", value: "high" },
    { label: "Medium", value: "medium" },
    { label: "Low", value: "low" },
  ]

const BOARD_COLUMNS: { status: TaskStatusValue; label: string }[] = [
  { status: "todo", label: "To do" },
  { status: "in_progress", label: "In progress" },
  { status: "done", label: "Done" },
]

function TasksPage() {
  const { q: initialQ } = Route.useSearch()
  const [statusFilter, setStatusFilter] = useState<TaskStatusValue | "all">(
    "all",
  )
  const [priorityFilter, setPriorityFilter] = useState<
    TaskPriorityValue | "all"
  >("all")
  const [searchQuery, setSearchQuery] = useState(initialQ ?? "")
  const [viewMode, setViewMode] = useState<"list" | "board">("list")
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<TaskPublic | null>(null)

  const { data: tasksData, isLoading } = useTasks({
    status: statusFilter === "all" ? undefined : statusFilter,
    priority: priorityFilter === "all" ? undefined : priorityFilter,
    q: searchQuery.trim() || undefined,
    page_size: 100,
  })
  const { data: projectsData } = useProjects()

  const startTask = useStartTask()
  const completeTask = useCompleteTask()
  const deleteTask = useDeleteTask()
  const updatePriority = useUpdateTaskPriority()

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectPublic>()
    for (const p of projectsData?.data ?? []) {
      map.set(p.id, p)
    }
    return map
  }, [projectsData])

  const tasks = tasksData?.data ?? []

  const openCreateDrawer = () => {
    setEditingTask(null)
    setDrawerOpen(true)
  }

  const openEditDrawer = (task: TaskPublic) => {
    setEditingTask(task)
    setDrawerOpen(true)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-[32px] md:text-[40px] leading-tight tracking-tight text-foreground">
            Tasks
          </h1>
          <p className="text-sm text-muted-foreground">
            {tasksData
              ? `${tasksData.count} ${tasksData.count === 1 ? "task" : "tasks"}`
              : "Organize work by due date, estimate, and priority."}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex items-center rounded-[8px] border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-xs font-medium transition-colors duration-150",
                viewMode === "list"
                  ? "bg-accent-soft text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <List className="size-3.5" strokeWidth={1.5} />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("board")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 text-xs font-medium transition-colors duration-150",
                viewMode === "board"
                  ? "bg-accent-soft text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <LayoutGrid className="size-3.5" strokeWidth={1.5} />
              Board
            </button>
          </div>

          <Button
            type="button"
            onClick={openCreateDrawer}
            className="rounded-[8px]"
          >
            <Plus className="size-4" strokeWidth={1.5} />
            <span>New task</span>
          </Button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatusFilter(f.value)}
              className={cn(
                "rounded-[8px] border px-3 py-1.5 text-xs font-medium transition-colors duration-150",
                statusFilter === f.value
                  ? "border-primary/20 bg-accent-soft text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}

          <span className="hidden sm:inline-block h-4 w-px bg-border mx-1" />

          {PRIORITY_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setPriorityFilter(f.value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150",
                priorityFilter === f.value
                  ? "border-primary/20 bg-accent-soft text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {f.value !== "all" && (
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    PRIORITY_META[f.value].dotClass,
                  )}
                />
              )}
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground"
            strokeWidth={1.5}
          />
          <Input
            type="search"
            placeholder="Search tasks..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-8 pl-8 rounded-[8px] border-border bg-card text-xs"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-[12px] border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Loading tasks...
        </div>
      ) : tasks.length === 0 ? (
        <section className="rounded-[12px] border border-border bg-card p-10 flex flex-col items-center justify-center text-center min-h-[280px]">
          <div className="mb-4 flex size-10 items-center justify-center rounded-[8px] bg-accent-soft text-primary">
            <CheckSquare className="size-5" strokeWidth={1.5} />
          </div>
          <h2 className="text-base font-medium text-foreground">
            No matching tasks
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Create a task or adjust your filters to see your work.
          </p>
          <Button
            type="button"
            onClick={openCreateDrawer}
            className="mt-5 rounded-[8px]"
          >
            <Plus className="size-4" strokeWidth={1.5} />
            <span>New task</span>
          </Button>
        </section>
      ) : viewMode === "list" ? (
        <div className="overflow-x-auto rounded-[12px] border border-border bg-card">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                <th className="py-2.5 pl-4 pr-3">Task</th>
                <th className="py-2.5 px-3">Project</th>
                <th className="py-2.5 px-3">Due</th>
                <th className="py-2.5 px-3">Est.</th>
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tasks.map((task) => {
                const project = task.project_id
                  ? projectMap.get(task.project_id)
                  : undefined
                const statusKey = (task.status ?? "todo") as TaskStatusValue
                const statusMeta = STATUS_META[statusKey] ?? STATUS_META.todo
                const isDone = task.status === "done"

                return (
                  <tr
                    key={task.id}
                    className="group hover:bg-muted/40 transition-colors"
                  >
                    <td className="py-2.5 pl-4 pr-3">
                      <button
                        type="button"
                        onClick={() => openEditDrawer(task)}
                        className="flex items-center gap-2.5 text-left"
                      >
                        <span
                          className={cn(
                            "size-2 rounded-full shrink-0",
                            statusMeta.dotClass,
                          )}
                          title={statusMeta.label}
                        />
                        <span
                          className={cn(
                            "font-medium text-foreground group-hover:text-primary transition-colors",
                            isDone && "line-through text-muted-foreground",
                          )}
                        >
                          {task.title}
                        </span>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-muted-foreground">
                      {project ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="size-2 rounded-full"
                            style={{
                              backgroundColor: project.color || "#2f5d50",
                            }}
                          />
                          {project.name}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-muted-foreground tabular-nums">
                      {formatDueDate(task.due_date)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-muted-foreground tabular-nums">
                      {formatEstimate(task.estimated_minutes)}
                    </td>
                    <td className="py-2.5 px-3">
                      <Select
                        value={(task.priority as TaskPriorityValue) || "medium"}
                        onValueChange={(value) =>
                          updatePriority.mutate({
                            id: task.id,
                            priority: value as TaskPriorityValue,
                          })
                        }
                      >
                        <SelectTrigger
                          aria-label={`Priority for ${task.title}`}
                          className="h-7 w-auto gap-1.5 border-0 bg-transparent px-1 shadow-none focus:ring-1"
                        >
                          <PriorityBadge priority={task.priority} />
                        </SelectTrigger>
                        <SelectContent className="rounded-[8px] border-border bg-card">
                          {PRIORITY_OPTIONS.map((p) => (
                            <SelectItem key={p} value={p}>
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className={cn(
                                    "size-2 rounded-full",
                                    PRIORITY_META[p].dotClass,
                                  )}
                                />
                                {PRIORITY_META[p].label}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        {task.status === "todo" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Start task"
                            onClick={() => startTask.mutate(task.id)}
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-primary"
                          >
                            <Play className="size-3.5" />
                            <span className="sr-only sm:not-sr-only sm:ml-1">
                              Start
                            </span>
                          </Button>
                        )}
                        {task.status !== "done" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            title="Complete task"
                            onClick={() => completeTask.mutate(task.id)}
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-primary"
                          >
                            <CheckCircle2 className="size-3.5" />
                            <span className="sr-only sm:not-sr-only sm:ml-1">
                              Done
                            </span>
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Edit task"
                          onClick={() => openEditDrawer(task)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="size-3.5" />
                          <span className="sr-only">Edit</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Delete task"
                          onClick={() => deleteTask.mutate(task.id)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                          <span className="sr-only">Delete</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {BOARD_COLUMNS.map((col) => {
            const colTasks = tasks.filter(
              (t) => (t.status || "todo") === col.status,
            )
            return (
              <div
                key={col.status}
                className="rounded-[12px] border border-border bg-muted/40 p-3 space-y-3 min-h-[260px]"
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "size-2 rounded-full",
                        STATUS_META[col.status].dotClass,
                      )}
                    />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {col.label}
                    </h2>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {colTasks.map((task) => {
                    const project = task.project_id
                      ? projectMap.get(task.project_id)
                      : undefined
                    return (
                      <div
                        key={task.id}
                        className="rounded-[10px] border border-border bg-card p-3.5 space-y-2.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openEditDrawer(task)}
                            className={cn(
                              "text-left text-sm font-medium text-foreground hover:text-primary transition-colors",
                              task.status === "done" &&
                                "line-through text-muted-foreground",
                            )}
                          >
                            {task.title}
                          </button>
                          <PriorityBadge priority={task.priority} />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {project && (
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="size-1.5 rounded-full"
                                style={{
                                  backgroundColor: project.color || "#2f5d50",
                                }}
                              />
                              {project.name}
                            </span>
                          )}
                          {task.estimated_minutes && (
                            <span className="tabular-nums">
                              {formatEstimate(task.estimated_minutes)}
                            </span>
                          )}
                          {task.due_date && (
                            <span className="tabular-nums">
                              Due {formatDueDate(task.due_date)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-1 pt-1 border-t border-border/60">
                          {task.status === "todo" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => startTask.mutate(task.id)}
                              className="h-7 px-2 text-xs"
                            >
                              <Play className="size-3 mr-1" />
                              Start
                            </Button>
                          )}
                          {task.status !== "done" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => completeTask.mutate(task.id)}
                              className="h-7 px-2 text-xs"
                            >
                              <CheckCircle2 className="size-3 mr-1" />
                              Done
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditDrawer(task)}
                            className="h-7 px-2 text-xs"
                          >
                            Edit
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <TaskDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        task={editingTask}
      />
    </div>
  )
}
