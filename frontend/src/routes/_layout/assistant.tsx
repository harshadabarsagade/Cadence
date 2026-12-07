import { createFileRoute } from "@tanstack/react-router"
import { Check, Plus, RefreshCw, Sparkles } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  type SuggestedTaskItem,
  type SummaryPeriod,
  useAiSuggestions,
  useAiSummary,
} from "@/hooks/useAssistant"
import { useCreateTask } from "@/hooks/useTasks"

export const Route = createFileRoute("/_layout/assistant")({
  component: AssistantPage,
  head: () => ({
    meta: [
      {
        title: "Assistant - Cadence",
      },
    ],
  }),
})

function AssistantPage() {
  const [period, setPeriod] = useState<SummaryPeriod>("week")
  const [addedTitles, setAddedTitles] = useState<Record<string, boolean>>({})

  const summaryMutation = useAiSummary()
  const suggestionsMutation = useAiSuggestions()
  const createTask = useCreateTask()

  const summary = summaryMutation.data
  const suggestionsData = suggestionsMutation.data

  const handleAddSuggestion = async (item: SuggestedTaskItem) => {
    try {
      await createTask.mutateAsync({
        title: item.title,
        estimated_minutes: item.estimated_minutes,
        priority: item.priority,
        status: "todo",
      })
      setAddedTitles((prev) => ({ ...prev, [item.title]: true }))
      toast.success("Added to your tasks")
    } catch {
      // handled by mutation
    }
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="font-serif text-[32px] md:text-[40px] leading-tight tracking-tight text-foreground">
          Assistant
        </h1>
        <p className="text-sm text-muted-foreground">
          Day/week synthesis and calm planning suggestions with deterministic
          fallback.
        </p>
      </header>

      {/* Summary card */}
      <section className="rounded-[12px] border border-border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="font-medium text-foreground">
              {period === "day" ? "Daily" : "Weekly"} Summary
            </h2>
            {summary && (
              <Badge variant="secondary" className="text-[11px] uppercase">
                {summary.source}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-[8px] border border-border bg-background p-0.5">
              {(["day", "week"] as SummaryPeriod[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1 rounded-[6px] text-xs font-medium capitalize transition-colors ${
                    period === p
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => summaryMutation.mutate(period)}
              disabled={summaryMutation.isPending}
              className="rounded-[8px] gap-1.5"
            >
              <RefreshCw
                className={`size-3.5 ${summaryMutation.isPending ? "animate-spin" : ""}`}
              />
              {summaryMutation.isPending ? "Generating..." : "Generate summary"}
            </Button>
          </div>
        </div>

        {summary ? (
          <div className="space-y-4 pt-1">
            <p className="text-sm font-medium text-foreground">
              {summary.headline}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[10px] border border-border bg-background p-4 space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Highlights
                </p>
                <ul className="space-y-1.5 text-sm text-foreground list-disc pl-4">
                  {summary.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-[10px] border border-border bg-background p-4 space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  Next steps
                </p>
                <ul className="space-y-1.5 text-sm text-foreground list-disc pl-4">
                  {summary.next_steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-[10px] border border-dashed border-border bg-background/60 p-6 text-center text-sm text-muted-foreground">
            Click <strong>Generate summary</strong> for a {period}ly synthesis
            of your completed and upcoming tasks.
          </div>
        )}
      </section>

      {/* Suggestions card */}
      <section className="rounded-[12px] border border-border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="font-medium text-foreground">
              Suggested Next Tasks
            </h2>
            {suggestionsData && (
              <Badge variant="secondary" className="text-[11px] uppercase">
                {suggestionsData.source}
              </Badge>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => suggestionsMutation.mutate()}
            disabled={suggestionsMutation.isPending}
            className="rounded-[8px] gap-1.5"
          >
            <Sparkles className="size-3.5" />
            {suggestionsMutation.isPending
              ? "Thinking..."
              : "Suggest next tasks"}
          </Button>
        </div>

        {suggestionsData ? (
          <div className="space-y-3">
            {suggestionsData.summary_note && (
              <p className="text-sm text-muted-foreground">
                {suggestionsData.summary_note}
              </p>
            )}
            <div className="space-y-2.5">
              {suggestionsData.suggestions.map((item) => {
                const isAdded = Boolean(addedTitles[item.title])
                return (
                  <div
                    key={item.title}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[10px] border border-border bg-background p-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-foreground">
                          {item.title}
                        </p>
                        <Badge variant="secondary" className="text-[11px]">
                          {item.estimated_minutes}m
                        </Badge>
                        <Badge
                          variant="outline"
                          className="text-[11px] capitalize"
                        >
                          {item.priority}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {item.reason}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={isAdded ? "secondary" : "default"}
                      disabled={isAdded || createTask.isPending}
                      onClick={() => handleAddSuggestion(item)}
                      className="shrink-0 rounded-[8px] gap-1.5"
                    >
                      {isAdded ? (
                        <>
                          <Check className="size-3.5" />
                          Added
                        </>
                      ) : (
                        <>
                          <Plus className="size-3.5" />
                          Add as task
                        </>
                      )}
                    </Button>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-[10px] border border-dashed border-border bg-background/60 p-6 text-center text-sm text-muted-foreground">
            Click <strong>Suggest next tasks</strong> to get tailored tasks you
            can confirm and add to your queue.
          </div>
        )}
      </section>
    </div>
  )
}
