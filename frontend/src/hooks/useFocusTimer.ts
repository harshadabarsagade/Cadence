import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { client } from "@/client/client.gen"
import { isLoggedIn } from "@/hooks/useAuth"

export interface FocusSession {
  id: string
  owner_id: string
  task_id: string | null
  target_seconds: number
  elapsed_seconds: number
  remaining_seconds: number
  status: string
  running_since: string | null
  created_at: string
  completed_at: string | null
}

type FocusTimerAction = "pause" | "resume" | "complete" | "reset"
const FOCUS_TIMER_QUERY_KEY = ["focus-timer", "active"]

export function useFocusTimer() {
  const queryClient = useQueryClient()

  const activeQuery = useQuery({
    queryKey: FOCUS_TIMER_QUERY_KEY,
    enabled: isLoggedIn(),
    queryFn: async (): Promise<FocusSession | null> => {
      const response = await client.get<FocusSession | null, unknown, true>({
        url: "/api/v1/timer/active",
      })
      return response.data
    },
  })

  const startMutation = useMutation({
    mutationFn: async (input: { targetMinutes: number; taskId?: string }) => {
      const response = await client.post<FocusSession, unknown, true>({
        url: "/api/v1/timer/sessions",
        body: {
          target_minutes: input.targetMinutes,
          task_id: input.taskId ?? null,
        },
        headers: { "Content-Type": "application/json" },
      })
      return response.data
    },
    onSuccess: (session) => {
      queryClient.setQueryData(FOCUS_TIMER_QUERY_KEY, session)
    },
  })

  const actionMutation = useMutation({
    mutationFn: async (action: FocusTimerAction) => {
      if (action === "reset") {
        await client.delete<{ message: string }, unknown, true>({
          url: "/api/v1/timer/active",
        })
        return null
      }

      const response = await client.post<FocusSession, unknown, true>({
        url: `/api/v1/timer/active/${action}`,
      })
      return response.data
    },
    onSuccess: (session) => {
      queryClient.setQueryData(FOCUS_TIMER_QUERY_KEY, session)
    },
  })

  return {
    ...activeQuery,
    isPending: startMutation.isPending || actionMutation.isPending,
    startSession: startMutation.mutateAsync,
    controlSession: actionMutation.mutateAsync,
  }
}
