import { useQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { CalendarDays, RefreshCw, Sparkles } from "lucide-react"
import { useMemo, useState } from "react"

import { client } from "@/client/client.gen"
import { useStartTask } from "@/hooks/useTasks"

type PlannedBlock = {
  task_id: string
  title: string
  priority: string
  minutes: number
  part_index: number
  part_total: number
  score: number
  slot: string
  is_deep: boolean
  due_date: string | null
}

type PlannerToday = {
  date: string
  timezone: string
  is_work_day: boolean
  daily_capacity_minutes: number
  scheduled_minutes: number
  remaining_minutes: number
  energy_peak: string
  blocks: PlannedBlock[]
  at_risk: Array<{
    task_id: string
    title: string
    priority: string
    estimated_minutes: number
    unscheduled_minutes: number
    score: number
    reason: string
    due_date: string | null
  }>
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"]

function localDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year, month - 1, day, 12)
}

function slotLabel(slot: string): string {
  return `${slot.charAt(0).toUpperCase()}${slot.slice(1)}`
}

function formatLongDate(value: string): string {
  return localDate(value).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  })
}

function isPlannerToday(value: unknown): value is PlannerToday {
  if (typeof value !== "object" || value === null) return false
  return (
    "date" in value &&
    typeof value.date === "string" &&
    "timezone" in value &&
    typeof value.timezone === "string" &&
    "is_work_day" in value &&
    typeof value.is_work_day === "boolean" &&
    "daily_capacity_minutes" in value &&
    typeof value.daily_capacity_minutes === "number" &&
    "scheduled_minutes" in value &&
    typeof value.scheduled_minutes === "number" &&
    "remaining_minutes" in value &&
    typeof value.remaining_minutes === "number" &&
    "energy_peak" in value &&
    typeof value.energy_peak === "string" &&
    "blocks" in value &&
    Array.isArray(value.blocks) &&
    "at_risk" in value &&
    Array.isArray(value.at_risk)
  )
}

export const Route = createFileRoute("/_layout/planner")({
  component: PlannerPage,
  head: () => ({ meta: [{ title: "Planner - Cadence" }] }),
})

function PlannerPage() {
  const queryClient = useQueryClient()
  const [view, setView] = useState<"weekly" | "monthly">("weekly")
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  const planQuery = useQuery({
    queryKey: ["planner", "today", timezone],
    queryFn: async () => {
      const response = await client.get({
        url: "/api/v1/planner/today",
        query: { timezone },
      })
      if (response.error || !isPlannerToday(response.data)) {
        throw new Error("Could not load today’s plan.")
      }
      return response.data
    },
  })
  const startTask = useStartTask()
  const plan = planQuery.data
  const weekDays = useMemo(() => {
    if (!plan) return []
    const today = localDate(plan.date)
    const monday = new Date(today)
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7))
    return WEEKDAYS.map((label, index) => {
      const date = new Date(monday)
      date.setDate(monday.getDate() + index)
      return {
        label,
        date,
        isToday: date.toDateString() === today.toDateString(),
      }
    })
  }, [plan])

  const startPlannedTask = async () => {
    const firstBlock = plan?.blocks[0]
    if (!firstBlock) return
    await startTask.mutateAsync(firstBlock.task_id)
    await queryClient.invalidateQueries({ queryKey: ["planner"] })
  }

  const refreshPlan = () => {
    void planQuery.refetch()
  }

  const monthCells = useMemo(() => {
    if (!plan) return []
    const date = localDate(plan.date)
    const firstDay = new Date(date.getFullYear(), date.getMonth(), 1, 12)
    const offset = (firstDay.getDay() + 6) % 7
    const dayCount = new Date(
      date.getFullYear(),
      date.getMonth() + 1,
      0,
    ).getDate()
    return [
      ...Array.from({ length: offset }, () => null),
      ...Array.from({ length: dayCount }, (_, index) => index + 1),
    ]
  }, [plan])

  return (
    <div className="flex flex-col gap-2xl">
      <header className="flex flex-col gap-lg">
        <div className="flex flex-wrap items-end justify-between gap-lg">
          <div className="flex flex-col gap-xs">
            <h1 className="font-display text-display-lg text-on-surface text-balance">
              Planner &amp; <span className="text-primary">time blocks.</span>
            </h1>
            <p className="font-body text-body-lg text-on-surface-variant">
              {plan
                ? `${formatLongDate(plan.date)} · ${(plan.scheduled_minutes / 60).toFixed(1)} hrs of focus planned`
                : "Plan your focus time around your capacity."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-sm">
            <div className="inline-flex items-center gap-xs rounded-full border border-outline-variant bg-surface-container-lowest p-xs shadow-sm">
              {(["weekly", "monthly"] as const).map((nextView) => (
                <button
                  key={nextView}
                  type="button"
                  aria-pressed={view === nextView}
                  onClick={() => setView(nextView)}
                  className={`rounded-full px-lg py-sm font-label text-label-md transition-colors ${
                    view === nextView
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant hover:bg-surface-container-low hover:text-primary"
                  }`}
                >
                  {nextView === "weekly" ? "Weekly" : "Monthly"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={refreshPlan}
              disabled={planQuery.isFetching}
              className="inline-flex items-center gap-xs rounded-full bg-primary px-xl py-sm font-label text-label-lg text-on-primary transition-colors hover:bg-violet-accent disabled:opacity-60"
            >
              {planQuery.isFetching ? (
                <RefreshCw className="size-[18px] animate-spin" />
              ) : (
                <Sparkles className="size-[18px]" />
              )}
              AI Auto-Schedule
            </button>
          </div>
        </div>
      </header>

      {planQuery.isError && (
        <p className="font-body text-body-sm text-priority-high" role="alert">
          Could not load today’s plan. {planQuery.error.message}
        </p>
      )}
      {planQuery.isLoading && (
        <p
          className="font-body text-body-sm text-on-surface-variant"
          role="status"
        >
          Loading your plan…
        </p>
      )}

      {plan && view === "weekly" && (
        <section aria-label="Weekly schedule" className="flex flex-col gap-xl">
          <div className="flex flex-col gap-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-2xl shadow-sm">
            <header className="flex items-center justify-between gap-md">
              <h2 className="font-title text-title-lg text-on-surface">
                Week of{" "}
                {weekDays[0]?.date.toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })}
              </h2>
              <span className="rounded-full bg-primary-container px-md py-xs font-label text-label-sm text-on-primary-container">
                {plan.is_work_day
                  ? `${plan.remaining_minutes}m capacity remaining`
                  : "Non-work day"}
              </span>
            </header>
            <div className="grid grid-cols-1 gap-md md:grid-cols-5">
              {weekDays.map((day) => (
                <div
                  key={day.label}
                  className={`flex min-h-28 flex-col gap-sm rounded-lg border p-md ${
                    day.isToday
                      ? "border-violet-accent bg-primary-container/60"
                      : "border-outline-variant bg-surface-container-low"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-title text-title-sm ${
                        day.isToday ? "text-primary" : "text-on-surface"
                      }`}
                    >
                      {day.label} {day.date.getDate()}
                    </span>
                    {day.isToday && (
                      <span className="rounded-full bg-primary px-sm py-xs font-label text-label-sm text-on-primary">
                        Today
                      </span>
                    )}
                  </div>
                  {day.isToday &&
                    plan.blocks.map((block, index) => (
                      <div
                        key={`${block.task_id}-${block.part_index}-${index}`}
                        className="flex flex-col gap-xs rounded-md border border-outline-variant bg-surface-container-lowest p-sm"
                      >
                        <span className="font-label text-label-sm tabular-nums text-primary">
                          {slotLabel(block.slot)} · {block.minutes}m focus
                        </span>
                        <span className="font-title text-title-sm text-on-surface">
                          {block.title}
                        </span>
                      </div>
                    ))}
                  {day.isToday && plan.blocks.length === 0 && (
                    <p className="font-body text-body-sm text-on-surface-variant">
                      No focus blocks planned.
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-xl lg:grid-cols-12">
            <article className="flex flex-col gap-md rounded-xl border border-outline-variant bg-surface-container-lowest p-2xl shadow-sm lg:col-span-7">
              <h2 className="font-title text-title-lg text-on-surface">
                Today’s agenda blocks
              </h2>
              {plan.blocks.length > 0 ? (
                <ul className="flex flex-col gap-sm">
                  {plan.blocks.map((block, index) => (
                    <li
                      key={`${block.task_id}-${block.part_index}-${index}`}
                      className="flex items-center justify-between gap-md rounded-md bg-surface-container-low p-md"
                    >
                      <div className="flex min-w-0 items-center gap-md">
                        <span className="w-24 shrink-0 font-label text-label-md tabular-nums text-primary">
                          {slotLabel(block.slot)}
                        </span>
                        <span className="truncate font-title text-title-sm text-on-surface">
                          {block.title} ({block.minutes}m)
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full bg-primary-container px-md py-xs font-label text-label-sm text-on-primary-container">
                        Focus
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-md bg-surface-container-low p-md font-body text-body-sm text-on-surface-variant">
                  Your agenda is clear. Add tasks to see focus blocks here.
                </p>
              )}
            </article>

            <article className="flex flex-col justify-between gap-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-2xl shadow-sm lg:col-span-5">
              <div className="flex flex-col gap-sm">
                <span className="self-start rounded-full bg-primary-container px-md py-xs font-label text-label-sm text-on-primary-container">
                  AI Slot Recommendation
                </span>
                <h2 className="font-headline text-headline-md text-on-surface">
                  {plan.blocks.length
                    ? `${slotLabel(plan.blocks[0].slot)} · ${plan.blocks[0].minutes} minutes`
                    : "No focus block available"}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  {plan.blocks.length
                    ? `${plan.blocks[0].title} is next in your capacity-aware plan.`
                    : "Add an active task and your planner will find a focus block."}
                </p>
              </div>
              <button
                type="button"
                onClick={startPlannedTask}
                disabled={!plan.blocks.length || startTask.isPending}
                className="w-full rounded-full bg-primary px-xl py-sm font-label text-label-lg text-on-primary transition-colors hover:bg-violet-accent disabled:cursor-not-allowed disabled:opacity-60"
              >
                {startTask.isPending
                  ? "Starting task…"
                  : plan.blocks.length
                    ? "Start planned task"
                    : "No task to start"}
              </button>
            </article>
          </div>
        </section>
      )}

      {plan && view === "monthly" && (
        <section
          aria-label="Monthly calendar"
          className="flex flex-col gap-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-2xl shadow-sm"
        >
          <header className="flex items-center justify-between gap-md">
            <h2 className="font-headline text-headline-md text-on-surface">
              {localDate(plan.date).toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </h2>
            <span className="font-body text-body-sm text-on-surface-variant">
              {plan.blocks.length} scheduled focus blocks today
            </span>
          </header>
          <div className="grid grid-cols-7 gap-sm text-center font-label text-label-sm text-on-surface-variant">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-sm">
            {monthCells.map((day, index) => {
              const isToday = day === localDate(plan.date).getDate()
              return (
                <div
                  key={day ?? `blank-${index}`}
                  className={`flex min-h-[76px] flex-col justify-between rounded-md p-md ${
                    isToday
                      ? "border border-violet-accent bg-primary-container"
                      : "bg-surface-container-low"
                  }`}
                >
                  {day !== null && (
                    <>
                      <span
                        className={`font-title text-title-sm ${
                          isToday ? "text-primary" : "text-on-surface"
                        }`}
                      >
                        {day}
                      </span>
                      {isToday && plan.blocks.length > 0 && (
                        <span className="truncate rounded-sm bg-primary px-xs py-xs font-label text-label-sm text-on-primary">
                          {plan.blocks.length} blocks
                        </span>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>
          <div className="flex items-center gap-sm text-on-surface-variant">
            <CalendarDays className="size-4" />
            <span className="font-body text-body-sm">
              Future dates will fill in as you plan tasks.
            </span>
          </div>
        </section>
      )}
    </div>
  )
}
