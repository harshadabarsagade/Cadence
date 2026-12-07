import { useQuery } from "@tanstack/react-query"

import { client } from "@/client/client.gen"
import { isLoggedIn } from "@/hooks/useAuth"

export interface AnalyticsOverview {
  completed_this_week: number
  planned_minutes: number
  estimate_accuracy_pct: number | null
  on_time_rate_pct: number | null
  total_tasks: number
  completed_tasks: number
}

export interface TrendPoint {
  date: string
  completed: number
  created: number
}

export interface CategoryStat {
  category: string
  total: number
  completed: number
  minutes: number
}

export interface AccuracyItem {
  title: string
  estimated_minutes: number
  actual_minutes: number
}

export function useAnalyticsOverview() {
  return useQuery({
    queryKey: ["analytics", "overview"],
    enabled: isLoggedIn(),
    queryFn: async (): Promise<AnalyticsOverview> => {
      const resp = await client.get({ url: "/api/v1/analytics/overview" })
      if (resp.error || !resp.data) throw new Error("Failed to load overview")
      return resp.data as unknown as AnalyticsOverview
    },
  })
}

export function useAnalyticsTrend(days = 14) {
  return useQuery({
    queryKey: ["analytics", "trend", days],
    enabled: isLoggedIn(),
    queryFn: async (): Promise<TrendPoint[]> => {
      const resp = await client.get({
        url: `/api/v1/analytics/trend?days=${days}`,
      })
      if (resp.error || !resp.data) throw new Error("Failed to load trend")
      const data = resp.data as unknown as { points: TrendPoint[] }
      return data.points
    },
  })
}

export function useAnalyticsCategories() {
  return useQuery({
    queryKey: ["analytics", "categories"],
    enabled: isLoggedIn(),
    queryFn: async (): Promise<CategoryStat[]> => {
      const resp = await client.get({ url: "/api/v1/analytics/categories" })
      if (resp.error || !resp.data) {
        throw new Error("Failed to load categories")
      }
      const data = resp.data as unknown as { items: CategoryStat[] }
      return data.items
    },
  })
}

export function useAnalyticsAccuracy() {
  return useQuery({
    queryKey: ["analytics", "accuracy"],
    enabled: isLoggedIn(),
    queryFn: async (): Promise<AccuracyItem[]> => {
      const resp = await client.get({ url: "/api/v1/analytics/accuracy" })
      if (resp.error || !resp.data) throw new Error("Failed to load accuracy")
      const data = resp.data as unknown as { items: AccuracyItem[] }
      return data.items
    },
  })
}
