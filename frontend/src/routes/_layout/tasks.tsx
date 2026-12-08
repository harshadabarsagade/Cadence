import { createFileRoute } from "@tanstack/react-router"
import { type FormEvent, useMemo, useState } from "react"

import type { TaskPublic } from "@/client"
import { TaskDrawer } from "@/components/Tasks/TaskDrawer"
import {
  type TaskPriorityValue,
  type TaskStatusValue,
  useCompleteTask,
  useCreateTask,
  useProjects,
  useTasks,
  useUpdateTask,
} from "@/hooks/useTasks"

type PriorityFilter = "all" | "high" | "medium" | "low"
type TaskView = "list" | "kanban"

const priorityOptions: {
  value: PriorityFilter
  label: string
}[] = [
  { value: "all", label: "All" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
]

const columns: { status: TaskStatusValue; label: string }[] = [
  { status: "todo", label: "To Do" },
  { status: "in_progress", label: "In Progress" },
  { status: "done", label: "Done" },
]

function priorityRank(priority?: string): number {
  switch (priority) {
    case "urgent":
      return 4
    case "high":
      return 3
    case "medium":
      return 2
    case "low":
      return 1
    default:
      return 0
  }
}

function matchesPriority(task: TaskPublic, filter: PriorityFilter): boolean {
  if (filter === "all") return true
  if (filter === "high") {
    return task.priority === "high" || task.priority === "urgent"
  }
  return task.priority === filter
}

function getTaskStatus(task: TaskPublic): TaskStatusValue {
  if (task.status === "done" || task.status === "in_progress") {
    return task.status
  }
  return "todo"
}

function statusLabel(status: TaskStatusValue): string {
  if (status === "done") return "Done"
  if (status === "in_progress") return "In Progress"
  return "To Do"
}

function priorityLabel(priority?: string): string {
  return priority
    ? `${priority.charAt(0).toUpperCase()}${priority.slice(1)}`
    : "Medium"
}

function priorityClass(priority?: string): string {
  if (priority === "urgent" || priority === "high") {
    return "bg-error-container text-on-error-container"
  }
  if (priority === "medium") {
    return "bg-warning-container text-on-warning-container"
  }
  return "bg-primary-container text-on-primary-container"
}

function dueLabel(task: TaskPublic): string {
  if (!task.due_date) {
    return task.estimated_minutes
      ? `${task.estimated_minutes} minutes`
      : "No estimate"
  }
  const date = new Date(task.due_date)
  if (!Number.isFinite(date.getTime())) return "Due date unavailable"
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const due = new Date(date)
  due.setHours(0, 0, 0, 0)
  const difference = Math.round((due.getTime() - today.getTime()) / 86_400_000)
  const dueText =
    difference === 0
      ? "Due today"
      : difference === 1
        ? "Due tomorrow"
        : date.toLocaleDateString(undefined, { month: "short", day: "numeric" })
  return task.estimated_minutes
    ? `${dueText} · ${task.estimated_minutes}m`
    : dueText
}

export const Route = createFileRoute("/_layout/tasks")({
  component: TasksPage,
  head: () => ({ meta: [{ title: "Tasks - Cadence" }] }),
})

function TasksPage() {
  const [view, setView] = useState<TaskView>("list")
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all")
  const [sortDescending, setSortDescending] = useState(true)
  const [title, setTitle] = useState("")
  const [newPriority, setNewPriority] = useState<TaskPriorityValue>("medium")
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<TaskPublic | null>(null)
  const [actionError, setActionError] = useState("")
  const tasksQuery = useTasks({ page_size: 100 })
  const projectsQuery = useProjects()
  const createTask = useCreateTask()
  const completeTask = useCompleteTask()
  const updateTask = useUpdateTask()
  const tasks = tasksQuery.data?.data ?? []

  const projectNames = useMemo(() => {
    return new Map(
      (projectsQuery.data?.data ?? []).map((project) => [
        project.id,
        project.name,
      ]),
    )
  }, [projectsQuery.data])

  const visibleTasks = useMemo(() => {
    return tasks
      .filter((task) => matchesPriority(task, priorityFilter))
      .slice()
      .sort((left, right) => {
        const difference =
          priorityRank(right.priority) - priorityRank(left.priority)
        return sortDescending ? difference : -difference
      })
  }, [priorityFilter, sortDescending, tasks])

  const activeCount = tasks.filter((task) => task.status !== "done").length
  const completedCount = tasks.length - activeCount

  const openEditDrawer = (task: TaskPublic) => {
    setEditingTask(task)
    setDrawerOpen(true)
  }

  const addTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const taskTitle = title.trim()
    if (!taskTitle || createTask.isPending) return
    setActionError("")
    try {
      await createTask.mutateAsync({
        title: taskTitle,
        priority: newPriority,
        status: "todo",
      })
      setTitle("")
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not create the task.",
      )
    }
  }

  const toggleTask = async (task: TaskPublic) => {
    setActionError("")
    try {
      if (task.status === "done") {
        await updateTask.mutateAsync({
          id: task.id,
          body: { status: "todo" },
        })
      } else {
        await completeTask.mutateAsync(task.id)
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not update the task.",
      )
    }
  }

  const loading = tasksQuery.isLoading || projectsQuery.isLoading
  const requestError = tasksQuery.error || projectsQuery.error

  return (
    <div className="flex flex-col gap-2xl">
      <header className="flex flex-col gap-lg">
        <div className="flex flex-wrap items-end justify-between gap-lg">
          <div className="flex flex-col gap-xs">
            <h1 className="font-display text-display-lg text-on-surface text-balance">
              Tasks &amp; <span className="text-primary">deliverables.</span>
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant">
              {activeCount} active items · {completedCount} completed
            </p>
          </div>
          <div
            className="inline-flex items-center gap-xs rounded-full border border-outline-variant bg-surface-container-lowest p-xs shadow-sm"
            role="group"
            aria-label="Task view switcher"
          >
            <button
              type="button"
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
              className={`inline-flex items-center gap-xs rounded-full px-lg py-sm font-label text-label-md transition-colors ${
                view === "list"
                  ? "bg-primary text-on-primary"
                  : "text-on-surface-variant hover:bg-surface-container-low hover:text-primary"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                view_list
              </span>
              List view
            </button>
            <button
              type="button"
              aria-pressed={view === "kanban"}
              onClick={() => setView("kanban")}
              className={`inline-flex items-center gap-xs rounded-full px-lg py-sm font-label text-label-md transition-colors ${
                view === "kanban"
                  ? "bg-primary text-on-primary"
                  : "text-on-surface-variant hover:bg-surface-container-low hover:text-primary"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">
                view_kanban
              </span>
              Kanban board
            </button>
          </div>
        </div>

        <form
          onSubmit={addTask}
          className="flex flex-wrap items-center gap-sm rounded-xl border border-outline-variant bg-surface-container-lowest p-md shadow-sm focus-within:border-violet-accent focus-within:ring-2 focus-within:ring-primary-container sm:flex-nowrap"
        >
          <span className="material-symbols-outlined ml-sm shrink-0 text-[20px] text-primary">
            add_task
          </span>
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Create a new task inline..."
            aria-label="New task title"
            className="min-w-[200px] flex-1 border-0 bg-transparent p-sm font-body text-body-lg text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-0"
          />
          <select
            value={newPriority}
            onChange={(event) =>
              setNewPriority(event.target.value as TaskPriorityValue)
            }
            aria-label="Task priority"
            className="rounded-full border border-outline-variant bg-surface-container-low px-md py-xs font-label text-label-md text-on-surface focus:border-violet-accent focus:outline-none focus:ring-0"
          >
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </select>
          <button
            type="submit"
            disabled={!title.trim() || createTask.isPending}
            className="inline-flex shrink-0 items-center gap-xs rounded-full bg-primary px-xl py-sm font-label text-label-lg text-on-primary transition-colors hover:bg-violet-accent disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            {createTask.isPending ? "Adding…" : "Add task"}
          </button>
        </form>
      </header>

      {(requestError || actionError) && (
        <p className="font-body text-body-sm text-priority-high" role="alert">
          {actionError ||
            (requestError instanceof Error
              ? requestError.message
              : "Could not load tasks from the server.")}
        </p>
      )}
      {loading && (
        <p
          className="font-body text-body-sm text-on-surface-variant"
          role="status"
        >
          Loading tasks…
        </p>
      )}

      <section
        aria-label="Task filters and sorting"
        className="flex flex-wrap items-center justify-between gap-md"
      >
        <div className="flex flex-wrap items-center gap-sm">
          {priorityOptions.map((option) => {
            const count =
              option.value === "all"
                ? tasks.length
                : tasks.filter((task) => matchesPriority(task, option.value))
                    .length
            const active = priorityFilter === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setPriorityFilter(option.value)}
                className={`rounded-full px-lg py-xs font-label text-label-md transition-colors ${
                  active
                    ? "bg-primary-container text-on-primary-container"
                    : "border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-primary-container hover:text-on-primary-container"
                }`}
              >
                {option.label} ({count})
              </button>
            )
          })}
        </div>
        <button
          type="button"
          aria-label="Toggle priority sort order"
          onClick={() => setSortDescending((current) => !current)}
          className="inline-flex items-center gap-xs rounded-full border border-outline-variant bg-surface-container-lowest px-lg py-xs font-label text-label-md text-on-surface transition-colors hover:bg-primary-container hover:text-on-primary-container"
        >
          <span className="material-symbols-outlined text-[18px] text-primary">
            sort
          </span>
          Sort: Priority ({sortDescending ? "High first" : "Low first"})
        </button>
      </section>

      {view === "list" ? (
        <section aria-label="Tasks list view" className="flex flex-col gap-md">
          <div className="flex flex-col gap-md rounded-xl border border-outline-variant bg-surface-container-lowest p-2xl shadow-sm">
            <header className="flex items-center justify-between gap-md">
              <h2 className="font-title text-title-lg text-on-surface">
                Active tasks
              </h2>
              <span className="rounded-full bg-primary-container px-md py-xs font-label text-label-md tabular-nums text-on-primary-container">
                {activeCount} remaining
              </span>
            </header>
            <ul className="flex flex-col gap-sm">
              {visibleTasks.length ? (
                visibleTasks.map((task) => {
                  const status = getTaskStatus(task)
                  const done = status === "done"
                  const project =
                    task.project_id && projectNames.get(task.project_id)
                  return (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-md rounded-md bg-surface-container-low p-lg"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-md">
                        <button
                          type="button"
                          aria-label={`${done ? "Reopen" : "Complete"} ${task.title}`}
                          onClick={() => void toggleTask(task)}
                          className="shrink-0 text-on-surface-variant"
                        >
                          <span
                            className={`material-symbols-outlined text-[22px] ${
                              done ? "text-primary" : "text-on-surface-variant"
                            }`}
                            style={
                              done
                                ? { fontVariationSettings: "'FILL' 1" }
                                : undefined
                            }
                          >
                            {done ? "check_box" : "check_box_outline_blank"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditDrawer(task)}
                          className="flex min-w-0 flex-1 flex-col text-left"
                        >
                          <span
                            className={`truncate font-title text-title-md ${
                              done
                                ? "text-on-surface-variant line-through"
                                : "text-on-surface"
                            }`}
                          >
                            {task.title}
                          </span>
                          <span className="font-body text-body-sm text-on-surface-variant">
                            {[project, dueLabel(task)]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </button>
                      </div>
                      <div className="flex shrink-0 items-center gap-sm">
                        <span
                          className={`rounded-full px-md py-xs font-label text-label-sm ${
                            done
                              ? "bg-success-container text-on-success-container"
                              : status === "in_progress"
                                ? "bg-primary-container text-on-primary-container"
                                : "border border-outline-variant bg-surface-container-lowest text-on-surface-variant"
                          }`}
                        >
                          {statusLabel(status)}
                        </span>
                        {!done && (
                          <span
                            className={`rounded-full px-md py-xs font-label text-label-md ${priorityClass(
                              task.priority,
                            )}`}
                          >
                            {priorityLabel(task.priority)}
                          </span>
                        )}
                      </div>
                    </li>
                  )
                })
              ) : (
                <li className="p-md font-body text-body-sm text-on-surface-variant">
                  {tasks.length
                    ? "No tasks match this priority."
                    : "No tasks yet. Add a task above to get started."}
                </li>
              )}
            </ul>
          </div>
        </section>
      ) : (
        <section
          aria-label="Tasks Kanban board"
          className="grid grid-cols-1 items-start gap-xl lg:grid-cols-3"
        >
          {columns.map((column) => {
            const columnTasks = visibleTasks.filter(
              (task) => getTaskStatus(task) === column.status,
            )
            return (
              <div
                key={column.status}
                className="flex flex-col gap-md rounded-xl border border-outline-variant bg-surface-container-lowest p-xl shadow-sm"
              >
                <header className="flex items-center justify-between gap-sm">
                  <h2 className="font-title text-title-lg text-on-surface">
                    {column.label}
                  </h2>
                  <span className="rounded-full bg-primary-container px-md py-xs font-label text-label-sm tabular-nums text-on-primary-container">
                    {columnTasks.length}
                  </span>
                </header>
                <div className="flex flex-col gap-sm">
                  {columnTasks.length ? (
                    columnTasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => openEditDrawer(task)}
                        className="flex flex-col gap-sm rounded-md border border-outline-variant bg-surface-container-low p-lg text-left"
                      >
                        <div className="flex items-center justify-between gap-sm">
                          <span
                            className={`rounded-full px-sm py-xs font-label text-label-sm ${priorityClass(
                              task.priority,
                            )}`}
                          >
                            {priorityLabel(task.priority)}
                          </span>
                          <span className="font-body text-body-sm text-on-surface-variant">
                            {task.estimated_minutes
                              ? `${task.estimated_minutes}m`
                              : ""}
                          </span>
                        </div>
                        <span
                          className={`font-title text-title-sm ${
                            column.status === "done"
                              ? "text-on-surface-variant line-through"
                              : "text-on-surface"
                          }`}
                        >
                          {task.title}
                        </span>
                        {task.project_id &&
                          projectNames.get(task.project_id) && (
                            <span className="font-body text-body-sm text-on-surface-variant">
                              {projectNames.get(task.project_id)}
                            </span>
                          )}
                      </button>
                    ))
                  ) : (
                    <p className="font-body text-body-sm text-on-surface-variant">
                      No tasks
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </section>
      )}

      <TaskDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        task={editingTask}
      />
    </div>
  )
}
