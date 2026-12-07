import { createFileRoute } from "@tanstack/react-router"
import { BarChart2 } from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import {
  useAnalyticsAccuracy,
  useAnalyticsCategories,
  useAnalyticsOverview,
  useAnalyticsTrend,
} from "@/hooks/useAnalytics"

export const Route = createFileRoute("/_layout/insights")({
  component: InsightsPage,
  head: () => ({
    meta: [
      {
        title: "Insights - Cadence",
      },
    ],
  }),
})

function InsightsPage() {
  const { data: overview } = useAnalyticsOverview()
  const { data: trend = [] } = useAnalyticsTrend(14)
  const { data: categories = [] } = useAnalyticsCategories()
  const { data: accuracy = [] } = useAnalyticsAccuracy()

  const tiles = [
    {
      label: "Completed this week",
      value: overview ? String(overview.completed_this_week) : "0",
      hint: "Tasks finished",
    },
    {
      label: "Planned minutes",
      value: overview ? `${overview.planned_minutes}m` : "0m",
      hint: "Across all tasks",
    },
    {
      label: "Estimate accuracy",
      value:
        overview?.estimate_accuracy_pct != null
          ? `${overview.estimate_accuracy_pct}%`
          : "—",
      hint: "Actual vs estimated",
    },
    {
      label: "On-time rate",
      value:
        overview?.on_time_rate_pct != null
          ? `${overview.on_time_rate_pct}%`
          : "—",
      hint: "Completed by due date",
    },
  ]

  const hasAnyTasks = (overview?.total_tasks ?? 0) > 0

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-serif text-[32px] md:text-[40px] leading-tight tracking-tight text-foreground">
          Insights
        </h1>
        <p className="text-sm text-muted-foreground">
          Track completion trends, category balance, and estimation accuracy.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="rounded-[12px] border border-border bg-card p-5 space-y-1.5"
          >
            <p className="text-xs font-medium text-muted-foreground">
              {tile.label}
            </p>
            <p className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {tile.value}
            </p>
            <p className="text-xs text-muted-foreground">{tile.hint}</p>
          </div>
        ))}
      </div>

      {!hasAnyTasks ? (
        <section className="rounded-[12px] border border-border bg-card p-10 flex flex-col items-center justify-center text-center min-h-[240px]">
          <div className="mb-4 flex size-10 items-center justify-center rounded-[8px] bg-accent-soft text-primary">
            <BarChart2 className="size-5" strokeWidth={1.5} />
          </div>
          <h2 className="text-base font-medium text-foreground">
            Charts appear as you complete tasks
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Complete a few planned tasks to unlock your completion trend line,
            category breakdown, and estimated vs. actual duration comparison.
          </p>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Completion Trend */}
          <section className="rounded-[12px] border border-border bg-card p-5 space-y-3 lg:col-span-2">
            <div>
              <h2 className="font-medium text-foreground">
                14-Day Completion Trend
              </h2>
              <p className="text-xs text-muted-foreground">
                Tasks created vs completed per day
              </p>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8e6e1" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="completed"
                    name="Completed"
                    stroke="#2f5d50"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="created"
                    name="Created"
                    stroke="#4a6b8a"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Category Breakdown */}
          <section className="rounded-[12px] border border-border bg-card p-5 space-y-3">
            <div>
              <h2 className="font-medium text-foreground">
                Tasks by Category / Project
              </h2>
              <p className="text-xs text-muted-foreground">
                Total vs completed tasks
              </p>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categories}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8e6e1" />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="total"
                    name="Total"
                    fill="#4a6b8a"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    fill="#2f5d50"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Estimated vs Actual */}
          <section className="rounded-[12px] border border-border bg-card p-5 space-y-3">
            <div>
              <h2 className="font-medium text-foreground">
                Estimated vs Actual Minutes
              </h2>
              <p className="text-xs text-muted-foreground">
                Recent completed tasks with tracked start & finish
              </p>
            </div>
            {accuracy.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center text-xs text-muted-foreground text-center px-4">
                Start and complete a task with a time estimate to compare
                estimated vs actual duration.
              </div>
            ) : (
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={accuracy}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8e6e1" />
                    <XAxis dataKey="title" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="estimated_minutes"
                      name="Estimated (m)"
                      fill="#a8741a"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="actual_minutes"
                      name="Actual (m)"
                      fill="#2f5d50"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
