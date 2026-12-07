import { useState } from "react"
import { toast } from "sonner"

import type { ProjectPublic } from "@/client"
import { VoiceInputControl } from "@/components/Common/VoiceInputControl"
import {
  PRIORITY_META,
  PRIORITY_OPTIONS,
} from "@/components/Tasks/PriorityBadge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
  type TaskPriorityValue,
  useCreateTask,
  useProjects,
} from "@/hooks/useTasks"
import { cn } from "@/lib/utils"

interface QuickCreateTaskDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function QuickCreateTaskDialog({
  open,
  onOpenChange,
}: QuickCreateTaskDialogProps) {
  const { data: projectsData } = useProjects()
  const projects: ProjectPublic[] = projectsData?.data ?? []
  const createTask = useCreateTask()

  const [title, setTitle] = useState("")
  const [projectId, setProjectId] = useState<string>("none")
  const [dueDate, setDueDate] = useState("")
  const [estimateMinutes, setEstimateMinutes] = useState("30")
  const [priority, setPriority] = useState<TaskPriorityValue>("medium")

  const resetForm = () => {
    setTitle("")
    setProjectId("none")
    setDueDate("")
    setEstimateMinutes("30")
    setPriority("medium")
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      toast.error("Please enter a task title.")
      return
    }

    const parsedEstimate = estimateMinutes
      ? Number.parseInt(estimateMinutes, 10)
      : null
    const isoDueDate = dueDate
      ? new Date(`${dueDate}T17:00:00Z`).toISOString()
      : null

    await createTask.mutateAsync({
      title: trimmed,
      project_id: projectId === "none" ? null : projectId,
      due_date: isoDueDate,
      estimated_minutes:
        parsedEstimate && !Number.isNaN(parsedEstimate) ? parsedEstimate : null,
      priority,
    })

    resetForm()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px] rounded-[12px] border border-border bg-card p-6 shadow-sm">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal text-foreground">
            New task
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Add a task with a time estimate so Cadence can fit it into your day.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="quick-task-title">Title</Label>
              <VoiceInputControl
                compact
                onTranscript={(val) => setTitle(val)}
              />
            </div>
            <Input
              id="quick-task-title"
              placeholder="Write Q3 roadmap draft"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-[8px] border-border bg-background"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="quick-task-project">Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger
                  id="quick-task-project"
                  className="rounded-[8px] border-border bg-background"
                >
                  <SelectValue placeholder="No project" />
                </SelectTrigger>
                <SelectContent className="rounded-[8px] border-border bg-card">
                  <SelectItem value="none">No project</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-task-due">Due date</Label>
              <Input
                id="quick-task-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="rounded-[8px] border-border bg-background"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="quick-task-estimate">Estimate (minutes)</Label>
              <Input
                id="quick-task-estimate"
                type="number"
                min={1}
                max={1440}
                step={5}
                value={estimateMinutes}
                onChange={(e) => setEstimateMinutes(e.target.value)}
                className="rounded-[8px] border-border bg-background"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-task-priority">Priority</Label>
              <Select
                value={priority}
                onValueChange={(value) =>
                  setPriority(value as TaskPriorityValue)
                }
              >
                <SelectTrigger
                  id="quick-task-priority"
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

          <DialogFooter className="pt-2">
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
              loading={createTask.isPending}
              className="rounded-[8px]"
            >
              Add task
            </LoadingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
