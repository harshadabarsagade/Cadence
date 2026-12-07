import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import {
  type ProjectCreate,
  ProjectsService,
  type TaskCreate,
  TasksService,
  type TaskUpdate,
} from "@/client"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"

export type TaskStatusValue = "todo" | "in_progress" | "done"
export type TaskPriorityValue = "low" | "medium" | "high" | "urgent"

export interface TaskFilters {
  status?: TaskStatusValue
  priority?: TaskPriorityValue
  project_id?: string
  q?: string
  page?: number
  page_size?: number
}

export function useTasks(filters: TaskFilters = {}) {
  return useQuery({
    queryKey: ["tasks", filters],
    queryFn: async () => {
      const response = await TasksService.readTasks({
        query: {
          status: filters.status,
          priority: filters.priority,
          project_id: filters.project_id,
          q: filters.q || undefined,
          page: filters.page ?? 1,
          page_size: filters.page_size ?? 100,
        },
      })
      return response.data
    },
  })
}

export function useProjects() {
  return useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const response = await ProjectsService.readProjects({
        query: { archived: false, page: 1, page_size: 100 },
      })
      return response.data
    },
  })
}

export function useCreateProject() {
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  return useMutation({
    mutationFn: async (body: ProjectCreate) => {
      const response = await ProjectsService.createProject({ body })
      return response.data
    },
    onSuccess: (project) => {
      toast.success(`Project "${project.name}" created`)
      queryClient.invalidateQueries({ queryKey: ["projects"] })
    },
    onError: handleError.bind(showErrorToast),
  })
}

export function useCreateTask() {
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  return useMutation({
    mutationFn: async (body: TaskCreate) => {
      const response = await TasksService.createTask({ body })
      return response.data
    },
    onSuccess: (task) => {
      toast.success(`Task "${task.title}" created`)
      queryClient.invalidateQueries({ queryKey: ["tasks"] })
    },
    onError: handleError.bind(showErrorToast),
  })
}

export function useUpdateTask() {
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: TaskUpdate }) => {
      const response = await TasksService.updateTask({
        path: { id },
        body,
      })
      return response.data
    },
    onSuccess: (task) => {
      toast.success(`Updated "${task.title}"`)
      queryClient.invalidateQueries({ queryKey: ["tasks"] })
    },
    onError: handleError.bind(showErrorToast),
  })
}

export function useStartTask() {
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  return useMutation({
    mutationFn: async (id: string) => {
      const response = await TasksService.startTask({ path: { id } })
      return response.data
    },
    onSuccess: (task) => {
      toast.success(`Started "${task.title}"`)
      queryClient.invalidateQueries({ queryKey: ["tasks"] })
    },
    onError: handleError.bind(showErrorToast),
  })
}

export function useCompleteTask() {
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  return useMutation({
    mutationFn: async (id: string) => {
      const response = await TasksService.completeTask({ path: { id } })
      return response.data
    },
    onSuccess: (task) => {
      toast.success(`Completed "${task.title}"`)
      queryClient.invalidateQueries({ queryKey: ["tasks"] })
    },
    onError: handleError.bind(showErrorToast),
  })
}

export function useUpdateTaskPriority() {
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  return useMutation({
    mutationFn: async ({
      id,
      priority,
    }: {
      id: string
      priority: TaskPriorityValue
    }) => {
      const response = await TasksService.updateTaskPriority({
        path: { id },
        body: { priority },
      })
      return response.data
    },
    onSuccess: (task) => {
      toast.success(`Priority set to ${task.priority}`)
      queryClient.invalidateQueries({ queryKey: ["tasks"] })
    },
    onError: handleError.bind(showErrorToast),
  })
}

export function useDeleteTask() {
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  return useMutation({
    mutationFn: async (id: string) => {
      await TasksService.deleteTask({ path: { id } })
    },
    onSuccess: () => {
      toast.success("Task deleted")
      queryClient.invalidateQueries({ queryKey: ["tasks"] })
    },
    onError: handleError.bind(showErrorToast),
  })
}
