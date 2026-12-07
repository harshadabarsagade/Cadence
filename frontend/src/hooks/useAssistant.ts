import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import type { TaskPublic } from "@/client"
import { client } from "@/client/client.gen"
import type { TaskPriorityValue } from "@/hooks/useTasks"

export type AiSource = "ai" | "rules"
export type SummaryPeriod = "day" | "week"

export interface SuggestedTaskItem {
  title: string
  estimated_minutes: number
  priority: TaskPriorityValue
  reason: string
}

export interface SuggestionsResponse {
  summary_note: string
  suggestions: SuggestedTaskItem[]
  source: AiSource
}

export interface SummaryResponse {
  period: SummaryPeriod
  headline: string
  highlights: string[]
  next_steps: string[]
  source: AiSource
}

export interface TaskParseResponse {
  title: string
  estimated_minutes: number | null
  priority: TaskPriorityValue
  due_date: string | null
  source: AiSource
}

export interface VoiceCommandRequest {
  transcript: string
  lang?: "en-IN" | "hi-IN"
}

export interface VoiceCommandResponse {
  reply_text: string
  source: AiSource
  actions: Array<Record<string, unknown>>
  created_tasks: TaskPublic[]
  updated_tasks: TaskPublic[]
}

function handleAiError(resp: unknown, fallback: string): never {
  if (resp && typeof resp === "object" && "response" in resp && resp.response) {
    const status = (resp.response as { status?: number }).status
    if (status === 429) {
      throw new Error("AI rate limit reached (20/hr). Try again later.")
    }
  }
  throw new Error(fallback)
}

export function useAiSuggestions() {
  return useMutation({
    mutationFn: async (): Promise<SuggestionsResponse> => {
      const resp = await client.post({
        url: "/api/v1/ai/suggestions",
      })
      if (resp.error || !resp.data) {
        handleAiError(resp, "Could not generate suggestions")
      }
      return resp.data as unknown as SuggestionsResponse
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not generate suggestions",
      )
    },
  })
}

export function useAiSummary() {
  return useMutation({
    mutationFn: async (period: SummaryPeriod): Promise<SummaryResponse> => {
      const resp = await client.post({
        url: "/api/v1/ai/summary",
        body: { period },
        headers: { "Content-Type": "application/json" },
      })
      if (resp.error || !resp.data) {
        handleAiError(resp, "Could not generate summary")
      }
      return resp.data as unknown as SummaryResponse
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not generate summary",
      )
    },
  })
}

export function useParseTask() {
  return useMutation({
    mutationFn: async (text: string): Promise<TaskParseResponse> => {
      const resp = await client.post({
        url: "/api/v1/tasks/parse",
        body: { text },
        headers: { "Content-Type": "application/json" },
      })
      if (resp.error || !resp.data) {
        handleAiError(resp, "Could not parse task")
      }
      return resp.data as unknown as TaskParseResponse
    },
  })
}

export function useVoiceCommand() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (
      payload: VoiceCommandRequest,
    ): Promise<VoiceCommandResponse> => {
      const resp = await client.post({
        url: "/api/v1/ai/voice-command",
        body: {
          transcript: payload.transcript,
          lang: payload.lang ?? "en-IN",
        },
        headers: { "Content-Type": "application/json" },
      })
      if (resp.error || !resp.data) {
        handleAiError(resp, "Could not process voice command")
      }
      return resp.data as unknown as VoiceCommandResponse
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] })
      queryClient.invalidateQueries({ queryKey: ["planner"] })
      queryClient.invalidateQueries({ queryKey: ["analytics"] })
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : "Could not process voice command",
      )
    },
  })
}
