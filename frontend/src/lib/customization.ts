import { useCallback, useEffect, useState } from "react"

export const DASHBOARD_LAYOUT_KEY = "cadence-dashboard-layout"
export const PREFERENCES_KEY = "cadence-preferences"
export const VIEW_PREFERENCES_KEY = "cadence-view-preferences"
export const ASSISTANT_ONBOARDING_KEY = "cadence-assistant-onboarding-dismissed"
export const DASHBOARD_NOTES_KEY = "cadence-dashboard-notes"
export const THEME_STORAGE_KEY = "cadence-theme"

const CUSTOMIZATION_EVENT = "cadence:customization-updated"

export const ALL_WIDGETS = [
  "up-next",
  "focus-timer",
  "monthly-progress",
  "priority-tasks",
  "daily-habits",
  "quick-notes",
] as const

export type WidgetId = (typeof ALL_WIDGETS)[number]
export type TopWidgetId = Exclude<WidgetId, "daily-habits" | "quick-notes">
export type StackWidgetId = Extract<WidgetId, "daily-habits" | "quick-notes">
export type WidgetSpan = 5 | 7 | 12

export interface DashboardLayoutState {
  visibleWidgets: Record<WidgetId, boolean>
  spans: Record<WidgetId, WidgetSpan>
  topWidgetOrder: TopWidgetId[]
  stackWidgetOrder: StackWidgetId[]
}

export const DEFAULT_TOP_ORDER: TopWidgetId[] = [
  "up-next",
  "focus-timer",
  "monthly-progress",
  "priority-tasks",
]

export const DEFAULT_STACK_ORDER: StackWidgetId[] = [
  "daily-habits",
  "quick-notes",
]

export const DEFAULT_SPANS: Record<WidgetId, WidgetSpan> = {
  "up-next": 7,
  "focus-timer": 5,
  "monthly-progress": 12,
  "priority-tasks": 7,
  "daily-habits": 5,
  "quick-notes": 5,
}

export const DEFAULT_VISIBLE_WIDGETS: Record<WidgetId, boolean> = {
  "up-next": true,
  "focus-timer": true,
  "monthly-progress": true,
  "priority-tasks": true,
  "daily-habits": true,
  "quick-notes": true,
}

export function getDefaultDashboardLayout(): DashboardLayoutState {
  return {
    visibleWidgets: { ...DEFAULT_VISIBLE_WIDGETS },
    spans: { ...DEFAULT_SPANS },
    topWidgetOrder: [...DEFAULT_TOP_ORDER],
    stackWidgetOrder: [...DEFAULT_STACK_ORDER],
  }
}

export type PreferenceKey = "morningBriefing" | "timerAlerts" | "quietHours"

export type UserPreferences = Record<PreferenceKey, boolean>

export const DEFAULT_PREFERENCES: UserPreferences = {
  morningBriefing: true,
  timerAlerts: true,
  quietHours: false,
}

export interface ViewPreferences {
  tasksView: "list" | "kanban"
  tasksSortDescending: boolean
  plannerView: "weekly" | "monthly"
}

export const DEFAULT_VIEW_PREFERENCES: ViewPreferences = {
  tasksView: "list",
  tasksSortDescending: true,
  plannerView: "weekly",
}

export function safeStorageGet(key: string): string | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function safeStorageSet(key: string, value: string): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function safeStorageRemove(key: string): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Ignore storage errors
  }
}

function emitCustomizationChange(key: string) {
  if (typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent(CUSTOMIZATION_EVENT, { detail: { key } }),
  )
}

function isValidSpan(value: unknown): value is WidgetSpan {
  return value === 5 || value === 7 || value === 12
}

function normalizeOrder<T extends WidgetId>(
  candidate: unknown,
  expected: readonly T[],
): T[] {
  if (!Array.isArray(candidate)) return [...expected]
  const validSet = new Set<T>(expected)
  const seen = new Set<T>()
  const result: T[] = []
  for (const item of candidate) {
    if (
      typeof item === "string" &&
      validSet.has(item as T) &&
      !seen.has(item as T)
    ) {
      seen.add(item as T)
      result.push(item as T)
    }
  }
  for (const item of expected) {
    if (!seen.has(item)) result.push(item)
  }
  return result
}

export function loadDashboardLayout(): DashboardLayoutState {
  const defaults = getDefaultDashboardLayout()
  const raw = safeStorageGet(DASHBOARD_LAYOUT_KEY)
  if (!raw) return defaults
  try {
    const parsed = JSON.parse(raw) as Partial<DashboardLayoutState> | null
    if (!parsed || typeof parsed !== "object") return defaults

    const visibleWidgets = { ...defaults.visibleWidgets }
    if (parsed.visibleWidgets && typeof parsed.visibleWidgets === "object") {
      for (const id of ALL_WIDGETS) {
        const value = parsed.visibleWidgets[id]
        if (typeof value === "boolean") {
          visibleWidgets[id] = value
        }
      }
    }

    const spans = { ...defaults.spans }
    if (parsed.spans && typeof parsed.spans === "object") {
      for (const id of ALL_WIDGETS) {
        const value = parsed.spans[id]
        if (isValidSpan(value)) {
          spans[id] = value
        }
      }
    }

    return {
      visibleWidgets,
      spans,
      topWidgetOrder: normalizeOrder(parsed.topWidgetOrder, DEFAULT_TOP_ORDER),
      stackWidgetOrder: normalizeOrder(
        parsed.stackWidgetOrder,
        DEFAULT_STACK_ORDER,
      ),
    }
  } catch {
    return defaults
  }
}

export function saveDashboardLayout(layout: DashboardLayoutState): void {
  safeStorageSet(DASHBOARD_LAYOUT_KEY, JSON.stringify(layout))
  emitCustomizationChange(DASHBOARD_LAYOUT_KEY)
}

export function loadPreferences(): UserPreferences {
  const raw = safeStorageGet(PREFERENCES_KEY)
  if (!raw) return { ...DEFAULT_PREFERENCES }
  try {
    const parsed = JSON.parse(raw) as Partial<Record<PreferenceKey, unknown>>
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_PREFERENCES }
    return {
      morningBriefing:
        typeof parsed.morningBriefing === "boolean"
          ? parsed.morningBriefing
          : DEFAULT_PREFERENCES.morningBriefing,
      timerAlerts:
        typeof parsed.timerAlerts === "boolean"
          ? parsed.timerAlerts
          : DEFAULT_PREFERENCES.timerAlerts,
      quietHours:
        typeof parsed.quietHours === "boolean"
          ? parsed.quietHours
          : DEFAULT_PREFERENCES.quietHours,
    }
  } catch {
    return { ...DEFAULT_PREFERENCES }
  }
}

export function savePreferences(preferences: UserPreferences): void {
  safeStorageSet(PREFERENCES_KEY, JSON.stringify(preferences))
  emitCustomizationChange(PREFERENCES_KEY)
}

export function usePreferences(): [
  UserPreferences,
  (
    updater: UserPreferences | ((current: UserPreferences) => UserPreferences),
  ) => void,
] {
  const [preferences, setPreferencesState] =
    useState<UserPreferences>(loadPreferences)

  useEffect(() => {
    const sync = () => setPreferencesState(loadPreferences())
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === PREFERENCES_KEY) {
        sync()
      }
    }
    const handleCustom = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail
      if (!detail?.key || detail.key === PREFERENCES_KEY) {
        sync()
      }
    }
    window.addEventListener("storage", handleStorage)
    window.addEventListener(CUSTOMIZATION_EVENT, handleCustom)
    return () => {
      window.removeEventListener("storage", handleStorage)
      window.removeEventListener(CUSTOMIZATION_EVENT, handleCustom)
    }
  }, [])

  const updatePreferences = useCallback(
    (
      updater:
        | UserPreferences
        | ((current: UserPreferences) => UserPreferences),
    ) => {
      setPreferencesState((current) => {
        const next = typeof updater === "function" ? updater(current) : updater
        savePreferences(next)
        return next
      })
    },
    [],
  )

  return [preferences, updatePreferences]
}

export function isQuietHoursActive(
  preferences: UserPreferences,
  now = new Date(),
): boolean {
  if (!preferences.quietHours) return false
  const hour = now.getHours()
  const minute = now.getMinutes()
  return hour > 18 || (hour === 18 && minute >= 30)
}

export function loadViewPreferences(): ViewPreferences {
  const raw = safeStorageGet(VIEW_PREFERENCES_KEY)
  if (!raw) return { ...DEFAULT_VIEW_PREFERENCES }
  try {
    const parsed = JSON.parse(raw) as Partial<ViewPreferences> | null
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULT_VIEW_PREFERENCES }
    }
    return {
      tasksView:
        parsed.tasksView === "list" || parsed.tasksView === "kanban"
          ? parsed.tasksView
          : DEFAULT_VIEW_PREFERENCES.tasksView,
      tasksSortDescending:
        typeof parsed.tasksSortDescending === "boolean"
          ? parsed.tasksSortDescending
          : DEFAULT_VIEW_PREFERENCES.tasksSortDescending,
      plannerView:
        parsed.plannerView === "weekly" || parsed.plannerView === "monthly"
          ? parsed.plannerView
          : DEFAULT_VIEW_PREFERENCES.plannerView,
    }
  } catch {
    return { ...DEFAULT_VIEW_PREFERENCES }
  }
}

export function updateViewPreferences(patch: Partial<ViewPreferences>): void {
  const next = { ...loadViewPreferences(), ...patch }
  safeStorageSet(VIEW_PREFERENCES_KEY, JSON.stringify(next))
  emitCustomizationChange(VIEW_PREFERENCES_KEY)
}

export function isAssistantOnboardingVisible(): boolean {
  return safeStorageGet(ASSISTANT_ONBOARDING_KEY) !== "true"
}

export function dismissAssistantOnboarding(): void {
  safeStorageSet(ASSISTANT_ONBOARDING_KEY, "true")
  emitCustomizationChange(ASSISTANT_ONBOARDING_KEY)
}

export function resetAllCustomization(): void {
  safeStorageRemove(DASHBOARD_LAYOUT_KEY)
  safeStorageRemove(PREFERENCES_KEY)
  safeStorageRemove(VIEW_PREFERENCES_KEY)
  safeStorageRemove(DASHBOARD_NOTES_KEY)
  safeStorageRemove(ASSISTANT_ONBOARDING_KEY)
  safeStorageRemove(THEME_STORAGE_KEY)
  emitCustomizationChange("*")
}
