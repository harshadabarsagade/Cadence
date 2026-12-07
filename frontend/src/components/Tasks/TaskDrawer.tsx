import { CheckCircle2, Play, Plus, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"

import type { ProjectPublic, TaskPublic } from "@/client"
import {
  PRIORITY_META,
  PRIORITY_OPTIONS,
  STATUS_META,
  toDateInputValue,
} from "@/components/Tasks/PriorityBadge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LoadingButton } from "@/components/ui/loading-button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  type TaskPriorityValue,
  type TaskStatusValue,
  useCompleteTask,
  useCreateProject,
  useCreateTask,
  useDeleteTask,
  useProjects,
  useStartTask,
  useUpdateTask,
  useUpdateTaskPriority,
} from "@/hooks/useTasks"
import { cn } from "@/lib/utils"

interface TaskDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  task?: TaskPublic | null
}

export function TaskDrawer({ open, onOpenChange, task }: TaskDrawerProps) {
  const isEditing = Boolean(task)
  const { data: projectsData } = useProjects()
  const projects: ProjectPublic[] = projectsData?.data ?? []

  const createTask = useCreateTask()
  const updateTask = useUpdateTask()
  const startTask = useStartTask()
  const completeTask = useCompleteTask()
  const updatePriority = useUpdateTaskPriority()
  const deleteTask = useDeleteTask()
  const createProject = useCreateProject()

  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [projectId, setProjectId] = useState<string>("none")
  const [dueDate, setDueDate] = useState("")
  const [estimateMinutes, setEstimateMinutes] = useState("30")
  const [status, setStatus] = useState<TaskStatusValue>("todo")
  const [priority, setPriority] = useState<TaskPriorityValue>("medium")
  const [newProjectName, setNewProjectName] = useState("")
  const [showNewProject, setShowNewProject] = useState(false)

  useEffect(() => {
    if (!open) return
    if (task) {
      setTitle(task.title)
      setDescription(task.description ?? "")
      setProjectId(task.project_id ?? "none")
      setDueDate(toDateInputValue(task.due_date))
      setEstimateMinutes(
        task.estimated_minutes ? String(task.estimated_minutes) : "",
      )
      setStatus((task.status as TaskStatusValue) || "todo")
      setPriority((task.priority as TaskPriorityValue) || "medium")
    } else {
      setTitle("")
      setDescription("")
      setProjectId("none")
      setDueDate("")
      setEstimateMinutes("30")
      setStatus("todo")
      setPriority("medium")
    }
    setShowNewProject(false)
    setNewProjectName("")
  }, [open, task])

  const handleCreateProject = async () => {
    const trimmed = newProjectName.trim()
    if (!trimmed) return
    const created = await createProject.mutateAsync({ name: trimmed })
    setProjectId(created.id)
    setNewProjectName("")
    setShowNewProject(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      toast.error("Task title is required.")
      return
    }

    const parsedEstimate = estimateMinutes
      ? Number.parseInt(estimateMinutes, 10)
      : null
    const isoDueDate = dueDate
      ? new Date(`${dueDate}T17:00:00Z`).toISOString()
      : null

    if (task) {
      await updateTask.mutateAsync({
        id: task.id,
        body: {
          title: trimmed,
          description: description.trim() || null,
          project_id: projectId === "none" ? null : projectId,
          due_date: isoDueDate,
          estimated_minutes:
            parsedEstimate && !Number.isNaN(parsedEstimate)
              ? parsedEstimate
              : null,
          status,
          priority,
        },
      })
    } else {
      await createTask.mutateAsync({
        title: trimmed,
        description: description.trim() || null,
        project_id: projectId === "none" ? null : projectId,
        due_date: isoDueDate,
        estimated_minutes:
          parsedEstimate && !Number.isNaN(parsedEstimate)
            ? parsedEstimate
            : null,
        status,
        priority,
      })
    }
    onOpenChange(false)
  }

  const handlePriorityOverride = async (nextPriority: TaskPriorityValue) => {
    setPriority(nextPriority)
    if (task) {
      await updatePriority.mutateAsync({ id: task.id, priority: nextPriority })
    }
  }

  const handleDelete = async () => {
    if (!task) return
    await deleteTask.mutateAsync(task.id)
    onOpenChange(false)
  }

  const isSaving = createTask.isPending || updateTask.isPending

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md bg-card border-l border-border p-0 flex flex-col"
      >
        <SheetHeader className="border-b border-border px-6 py-5">
          <SheetTitle className="font-serif text-2xl font-normal text-foreground">
            {isEditing ? "Edit task" : "New task"}
          </SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">
            {isEditing
              ? "Update details, override priority, or change status."
              : "Add a task with a realistic time estimate."}
          </SheetDescription>
        </SheetHeader>

        <form
          id="task-drawer-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="drawer-task-title">Title</Label>
            <Input
              id="drawer-task-title"
              placeholder="Finalize Q3 product roadmap"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-[8px] border-border bg-background"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="drawer-task-description">Notes</Label>
            <textarea
              id="drawer-task-description"
              rows={3}
              placeholder="Optional context, links, or acceptance criteria..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-[8px] border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="drawer-task-project">Project</Label>
              <button
                type="button"
                onClick={() => setShowNewProject((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <Plus className="size-3" />
                New project
              </button>
            </div>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger
                id="drawer-task-project"
                className="rounded-[8px] border-border bg-background"
              >
                <SelectValue placeholder="No project" />
              </SelectTrigger>
              <SelectContent className="rounded-[8px] border-border bg-card">
                <SelectItem value="none">No project</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: p.color || "#2f5d50" }}
                      />
                      {p.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {showNewProject && (
              <div className="flex items-center gap-2 pt-1">
                <Input
                  placeholder="Project name"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  className="h-8 rounded-[8px] border-border bg-background text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCreateProject}
                  disabled={createProject.isPending}
                  className="h-8 rounded-[8px] text-xs"
                >
                  Add
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="drawer-task-due">Due date</Label>
              <Input
                id="drawer-task-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="rounded-[8px] border-border bg-background"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="drawer-task-estimate">Estimate (min)</Label>
              <Input
                id="drawer-task-estimate"
                type="number"
                min={1}
                max={1440}
                step={5}
                value={estimateMinutes}
                onChange={(e) => setEstimateMinutes(e.target.value)}
                className="rounded-[8px] border-border bg-background"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="drawer-task-status">Status</Label>
              <Select
                value={status}
                onValueChange={(v) => setStatus(v as TaskStatusValue)}
              >
                <SelectTrigger
                  id="drawer-task-status"
                  className="rounded-[8px] border-border bg-background"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-[8px] border-border bg-card">
                  {(["todo", "in_progress", "done"] as TaskStatusValue[]).map(
                    (s) => (
                      <SelectItem key={s} value={s}>
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={cn(
                              "size-2 rounded-full",
                              STATUS_META[s].dotClass,
                            )}
                          />
                          {STATUS_META[s].label}
                        </span>
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="drawer-task-priority">
                {isEditing ? "Priority override" : "Priority"}
              </Label>
              <Select
                value={priority}
                onValueChange={(v) =>
                  handlePriorityOverride(v as TaskPriorityValue)
                }
              >
                <SelectTrigger
                  id="drawer-task-priority"
                  className="rounded-[8px] border-border bg-background"
                >
                  <SelectValue />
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
            </div>
          </div>

          {isEditing && task && (
            <div className="pt-2 border-t border-border space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Quick actions
              </p>
              <div className="flex flex-wrap gap-2">
                {task.status !== "in_progress" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      await startTask.mutateAsync(task.id)
                      onOpenChange(false)
                    }}
                    disabled={startTask.isPending}
                    className="rounded-[8px] text-xs"
                  >
                    <Play className="size-3.5" />
                    Start
                  </Button>
                )}
                {task.status !== "done" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      await completeTask.mutateAsync(task.id)
                      onOpenChange(false)
                    }}
                    disabled={completeTask.isPending}
                    className="rounded-[8px] text-xs"
                  >
                    <CheckCircle2 className="size-3.5" />
                    Complete
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleDelete}
                  disabled={deleteTask.isPending}
                  className="rounded-[8px] text-xs text-destructive hover:text-destructive hover:bg-destructive/10 ml-auto"
                >
                  <Trash2 className="size-3.5" />
                  Delete
                </Button>
              </div>
            </div>
          )}
        </form>

        <SheetFooter className="border-t border-border px-6 py-4 flex-row justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-[8px]"
          >
            Cancel
          </Button>
          <LoadingButton
            type="submit"
            form="task-drawer-form"
            loading={isSaving}
            className="rounded-[8px]"
          >
            {isEditing ? "Save changes" : "Create task"}
          </LoadingButton>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
