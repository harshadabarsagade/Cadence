import { useQueryClient } from "@tanstack/react-query"
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { toast } from "sonner"

import type { TaskPublic } from "@/client"
import { TaskDrawer } from "@/components/Tasks/TaskDrawer"
import { useAnalyticsOverview, useAnalyticsTrend } from "@/hooks/useAnalytics"
import { useParseTask, useVoiceCommand } from "@/hooks/useAssistant"
import useAuth from "@/hooks/useAuth"
import { useFocusTimer } from "@/hooks/useFocusTimer"
import { useLiveVoiceAgent } from "@/hooks/useLiveVoiceAgent"
import { useProfile } from "@/hooks/useProfile"
import {
  useCompleteTask,
  useCreateTask,
  useStartTask,
  useTasks,
  useUpdateTask,
} from "@/hooks/useTasks"
import {
  ALL_WIDGETS,
  DASHBOARD_LAYOUT_KEY,
  DASHBOARD_NOTES_KEY,
  dismissAssistantOnboarding,
  getDefaultDashboardLayout,
  isAssistantOnboardingVisible,
  isQuietHoursActive,
  loadDashboardLayout,
  type StackWidgetId,
  saveDashboardLayout,
  type TopWidgetId,
  usePreferences,
  type WidgetId,
  type WidgetSpan,
} from "@/lib/customization"

const TIMER_CIRCUMFERENCE = 238.76

type WidgetOrder = "previous" | "next"
type DashboardMessage = { id: number; role: "user" | "assistant"; text: string }

const SPAN_CLASSES: Record<WidgetSpan, string> = {
  5: "lg:col-span-5",
  7: "lg:col-span-7",
  12: "lg:col-span-12",
}
const WIDGET_LABELS: Record<WidgetId, string> = {
  "up-next": "Up next",
  "focus-timer": "Focus timer",
  "monthly-progress": "Monthly progress",
  "priority-tasks": "Priority tasks",
  "daily-habits": "Daily habits",
  "quick-notes": "Quick notes",
}

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return "Good morning"
  if (hour < 17) return "Good afternoon"
  return "Good evening"
}

function getFirstName(fullName?: string | null): string {
  return fullName?.trim().split(/\s+/)[0] ?? "there"
}

function getPriorityRank(priority?: string): number {
  switch (priority) {
    case "urgent":
      return 4
    case "high":
      return 3
    case "medium":
      return 2
    case "low":
      return 1
    default:
      return 0
  }
}

function formatPriority(priority?: string): string {
  if (!priority) return "Normal"
  return priority.charAt(0).toUpperCase() + priority.slice(1)
}

function formatFocusTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
}

function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`
}

function isTaskComplete(task: TaskPublic): boolean {
  return task.status === "done"
}

function isDueToday(task: TaskPublic, today: string): boolean {
  return task.due_date?.slice(0, 10) === today
}

function currentStreak(points: { date: string; completed: number }[]): number {
  const completedDays = new Set(
    points
      .filter((point) => point.completed > 0)
      .map((point) => point.date.slice(0, 10)),
  )
  let streak = 0
  const cursor = new Date()
  cursor.setHours(0, 0, 0, 0)
  const todayKey = cursor.toISOString().slice(0, 10)
  if (!completedDays.has(todayKey)) cursor.setDate(cursor.getDate() - 1)

  while (completedDays.has(cursor.toISOString().slice(0, 10))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

function getWidgetClasses(
  base: string,
  span: WidgetSpan,
  visible: boolean,
  isStackWidget = false,
): string {
  const spanClass = isStackWidget ? "w-full" : SPAN_CLASSES[span]
  return `bento-widget relative ${visible ? "" : "hidden"} ${spanClass} ${base}`
}

function DashboardSidebar({
  assistantOpen,
  onToggleAssistant,
  orbRef,
}: {
  assistantOpen: boolean
  onToggleAssistant: () => void
  orbRef: React.RefObject<HTMLButtonElement | null>
}) {
  return (
    <aside
      aria-label="Primary navigation"
      className="h-screen min-h-0 w-20 shrink-0 bg-surface-container-lowest border-r border-outline-variant flex flex-col items-center justify-between py-2xl px-sm z-20 overflow-hidden"
    >
      <div className="flex flex-col items-center gap-2xl w-full">
        <a
          href="/"
          aria-label="Cadence Home"
          className="w-11 h-11 rounded-md flex items-center justify-center hover:opacity-95 transition-opacity duration-state-change ease-state-change"
        >
          <img
            src="/images/logo-icon-smartassistant-webflow-template.png"
            alt="Cadence"
            className="w-11 h-11 object-contain"
          />
        </a>

        <nav className="flex flex-col items-center gap-md w-full">
          <a
            href="/dashboard"
            aria-current="page"
            className="group relative w-12 h-12 rounded-md bg-primary-container text-primary flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              style={{ fontVariationSettings: "'FILL' 1" }}
              aria-hidden="true"
            >
              home
            </span>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-state-change ease-state-change absolute left-14 px-md py-xs rounded-full bg-on-surface text-surface-container-lowest font-label text-label-md whitespace-nowrap shadow-md z-30">
              Home
            </span>
          </a>
          <a
            href="/tasks"
            className="group relative w-12 h-12 rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-primary flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              aria-hidden="true"
            >
              check_circle
            </span>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-state-change ease-state-change absolute left-14 px-md py-xs rounded-full bg-on-surface text-surface-container-lowest font-label text-label-md whitespace-nowrap shadow-md z-30">
              Tasks
            </span>
          </a>
          <a
            href="/planner"
            className="group relative w-12 h-12 rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-primary flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              aria-hidden="true"
            >
              calendar_month
            </span>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-state-change ease-state-change absolute left-14 px-md py-xs rounded-full bg-on-surface text-surface-container-lowest font-label text-label-md whitespace-nowrap shadow-md z-30">
              Planner
            </span>
          </a>
          <a
            href="/insights"
            className="group relative w-12 h-12 rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-primary flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              aria-hidden="true"
            >
              bar_chart
            </span>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-state-change ease-state-change absolute left-14 px-md py-xs rounded-full bg-on-surface text-surface-container-lowest font-label text-label-md whitespace-nowrap shadow-md z-30">
              Insights
            </span>
          </a>
          <a
            href="/assistant"
            aria-label="Assistant"
            className="group relative w-12 h-12 rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-primary flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              aria-hidden="true"
            >
              auto_awesome
            </span>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-state-change ease-state-change absolute left-14 px-md py-xs rounded-full bg-on-surface text-surface-container-lowest font-label text-label-md whitespace-nowrap shadow-md z-30">
              Assistant
            </span>
          </a>
          <a
            href="/settings"
            className="group relative w-12 h-12 rounded-md text-on-surface-variant hover:bg-surface-container-low hover:text-primary flex items-center justify-center transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent"
          >
            <span
              className="material-symbols-outlined text-[22px]"
              aria-hidden="true"
            >
              settings
            </span>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-state-change ease-state-change absolute left-14 px-md py-xs rounded-full bg-on-surface text-surface-container-lowest font-label text-label-md whitespace-nowrap shadow-md z-30">
              Settings
            </span>
          </a>
        </nav>
      </div>

      <div className="group relative flex items-center justify-center">
        <button
          ref={orbRef}
          type="button"
          id="rail-orb-toggle"
          aria-label="Toggle Cadence Assistant"
          aria-expanded={assistantOpen}
          onClick={onToggleAssistant}
          className="w-11 h-11 rounded-full cadence-orb transition-transform duration-state-change ease-state-change hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent focus-visible:ring-offset-2"
        />
        <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-state-change ease-state-change absolute left-14 px-md py-xs rounded-full bg-on-surface text-surface-container-lowest font-label text-label-md whitespace-nowrap shadow-md z-30">
          Open Assistant
        </span>
      </div>
    </aside>
  )
}

function DashboardHeader({
  firstName,
  editMode,
  assistantOpen,
  quietHoursActive,
  commandText,
  onCommandTextChange,
  onCommandSubmit,
  onToggleEdit,
  onOpenAssistant,
  onNotificationsClick,
  onVoiceInput,
}: {
  firstName: string
  editMode: boolean
  assistantOpen: boolean
  quietHoursActive: boolean
  commandText: string
  onCommandTextChange: (value: string) => void
  onCommandSubmit: (event: FormEvent<HTMLFormElement>) => void
  onToggleEdit: () => void
  onOpenAssistant: () => void
  onNotificationsClick: () => void
  onVoiceInput: () => void
}) {
  return (
    <header className="flex flex-col gap-lg">
      <div className="flex items-center justify-between gap-lg">
        <div className="flex items-center gap-md">
          <span
            role="img"
            aria-label={firstName}
            className="inline-flex w-10 h-10 shrink-0 items-center justify-center rounded-full border border-outline-variant bg-primary-container font-title text-title-md text-primary shadow-sm"
          >
            {firstName.charAt(0).toUpperCase()}
          </span>
          <span
            className="font-title text-title-md text-on-surface"
            data-design-text-token="title-md"
          >
            {getGreeting()}, {firstName}
          </span>
        </div>

        <div className="flex items-center gap-sm">
          <button
            type="button"
            id="toggle-edit-btn"
            aria-pressed={editMode}
            onClick={onToggleEdit}
            className={`inline-flex items-center gap-xs px-lg py-sm rounded-full border border-outline-variant font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent transition-colors duration-state-change ease-state-change ${
              editMode
                ? "bg-primary text-on-primary"
                : "bg-surface-container-lowest text-on-surface hover:bg-primary-container hover:text-on-primary-container"
            }`}
          >
            <span
              className={`material-symbols-outlined text-[18px] ${
                editMode ? "text-on-primary" : "text-primary"
              }`}
              aria-hidden="true"
            >
              tune
            </span>
            <span id="toggle-edit-label" data-design-text-token="label-md">
              {editMode ? "Done" : "Customize"}
            </span>
          </button>
          {!assistantOpen && (
            <button
              type="button"
              id="open-assistant-pill"
              onClick={onOpenAssistant}
              className="inline-flex items-center gap-sm px-lg py-sm rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-md hover:bg-primary-container hover:text-on-primary-container transition-colors duration-state-change ease-state-change"
            >
              <span
                className="w-4 h-4 rounded-full cadence-orb inline-block"
                aria-hidden="true"
              />
              <span data-design-text-token="label-md">Ask Cadence</span>
            </button>
          )}
          <button
            data-component-id="button-icon"
            data-component-type="button"
            data-component-variant="icon"
            type="button"
            aria-label="Notifications"
            onClick={onNotificationsClick}
            className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-lowest text-on-surface-variant border border-outline-variant hover:bg-primary-container hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent transition-colors duration-state-change ease-state-change"
          >
            <span
              className="material-symbols-outlined text-[20px]"
              aria-hidden="true"
            >
              {quietHoursActive ? "notifications_off" : "notifications"}
            </span>
            {!quietHoursActive && (
              <span
                className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-violet-accent"
                aria-hidden="true"
              />
            )}
          </button>
        </div>
      </div>

      <h1
        data-component-id="typography-display"
        data-component-type="typography"
        data-component-variant="display"
        data-design-text-token="display-lg"
        className="font-display text-display-lg text-on-surface text-balance"
      >
        Your day, <span className="text-primary">already prepped.</span>
      </h1>

      <form id="command-form" className="w-full" onSubmit={onCommandSubmit}>
        <label
          data-component-id="input-field-icon"
          data-component-type="input-field"
          data-component-variant="with-icon"
          className="flex items-center gap-md w-full rounded-full bg-surface-container-lowest border border-outline-variant pl-xl pr-sm py-sm cadence-card-shadow focus-within:border-violet-accent focus-within:ring-2 focus-within:ring-primary-container transition-colors duration-state-change ease-state-change"
        >
          <span
            className="w-7 h-7 rounded-full cadence-orb shrink-0"
            aria-hidden="true"
          />
          <input
            id="command-input"
            type="text"
            value={commandText}
            onChange={(event) => onCommandTextChange(event.target.value)}
            placeholder="Ask Cadence anything..."
            aria-label="Ask Cadence anything"
            className="w-full border-0 bg-transparent p-0 font-body text-body-lg text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
          />
          <div className="flex items-center gap-xs shrink-0">
            <button
              type="button"
              aria-label="Voice input"
              onClick={onVoiceInput}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full text-on-surface-variant hover:bg-surface-container-low hover:text-primary transition-colors duration-state-change ease-state-change"
            >
              <span
                className="material-symbols-outlined text-[20px]"
                aria-hidden="true"
              >
                mic
              </span>
            </button>
            <button
              type="submit"
              aria-label="Send command"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary text-on-primary hover:bg-violet-accent transition-colors duration-state-change ease-state-change"
            >
              <span
                className="material-symbols-outlined text-[18px]"
                aria-hidden="true"
              >
                arrow_upward
              </span>
            </button>
          </div>
        </label>
      </form>
    </header>
  )
}

function WidgetEditBar({
  id,
  span,
  editMode,
  onMove,
  onResize,
  onHide,
}: {
  id: WidgetId
  span: WidgetSpan
  editMode: boolean
  onMove: (id: WidgetId, direction: WidgetOrder) => void
  onResize: (id: WidgetId) => void
  onHide: (id: WidgetId) => void
}) {
  return (
    <div
      className={`widget-edit-bar ${
        editMode ? "flex" : "hidden"
      } absolute top-3 right-3 z-10 items-center gap-xs bg-surface-container-lowest/95 border border-outline-variant rounded-full px-sm py-xs shadow-sm`}
    >
      <button
        type="button"
        onClick={() => onMove(id, "previous")}
        aria-label="Move widget earlier"
        className="w-7 h-7 rounded-full hover:bg-primary-container text-on-surface-variant hover:text-primary flex items-center justify-center"
      >
        <span
          className="material-symbols-outlined text-[16px]"
          aria-hidden="true"
        >
          arrow_back
        </span>
      </button>
      <button
        type="button"
        onClick={() => onMove(id, "next")}
        aria-label="Move widget later"
        className="w-7 h-7 rounded-full hover:bg-primary-container text-on-surface-variant hover:text-primary flex items-center justify-center"
      >
        <span
          className="material-symbols-outlined text-[16px]"
          aria-hidden="true"
        >
          arrow_forward
        </span>
      </button>
      <button
        type="button"
        onClick={() => onResize(id)}
        aria-label="Toggle widget width"
        className="px-sm h-7 rounded-full hover:bg-primary-container font-label text-label-sm text-primary flex items-center justify-center"
      >
        <span data-design-text-token="label-sm">
          {span === 12 ? "Full" : span === 7 ? "Wide" : "Compact"}
        </span>
      </button>
      <button
        type="button"
        onClick={() => onHide(id)}
        aria-label="Hide widget"
        className="w-7 h-7 rounded-full hover:bg-error-container text-on-surface-variant hover:text-on-error-container flex items-center justify-center"
      >
        <span
          className="material-symbols-outlined text-[16px]"
          aria-hidden="true"
        >
          close
        </span>
      </button>
    </div>
  )
}

function DashboardCustomizeTray({
  editMode,
  visibleWidgets,
  onToggleWidget,
  onReset,
}: {
  editMode: boolean
  visibleWidgets: Record<WidgetId, boolean>
  onToggleWidget: (id: WidgetId) => void
  onReset: () => void
}) {
  return (
    <div
      id="edit-tray"
      className={`${
        editMode ? "flex" : "hidden"
      } rounded-xl bg-surface-container-lowest border border-violet-accent p-lg cadence-card-shadow flex-col gap-md`}
    >
      <div className="flex items-center justify-between gap-md flex-wrap">
        <div className="flex items-center gap-sm">
          <span
            className="material-symbols-outlined text-[18px] text-primary"
            aria-hidden="true"
          >
            dashboard_customize
          </span>
          <span
            className="font-title text-title-sm text-on-surface"
            data-design-text-token="title-sm"
          >
            Customize developer grid
          </span>
          <span
            className="font-body text-body-sm text-on-surface-variant"
            data-design-text-token="body-sm"
          >
            Toggle widgets, reorder, or resize any card below.
          </span>
        </div>
        <button
          type="button"
          id="reset-layout-btn"
          onClick={onReset}
          className="px-md py-xs rounded-full bg-surface-container-low text-primary font-label text-label-md hover:bg-primary-container transition-colors duration-state-change ease-state-change"
        >
          <span data-design-text-token="label-md">Reset default</span>
        </button>
      </div>
      <div id="widget-toggles" className="flex flex-wrap items-center gap-sm">
        {ALL_WIDGETS.map((id) => (
          <button
            key={id}
            type="button"
            data-toggle-widget={id}
            aria-pressed={visibleWidgets[id]}
            onClick={() => onToggleWidget(id)}
            className={`widget-toggle-chip inline-flex items-center gap-xs px-md py-xs rounded-full font-label text-label-md transition-colors duration-state-change ease-state-change ${
              visibleWidgets[id]
                ? "bg-primary-container text-on-primary-container"
                : "bg-surface-container-low text-on-surface-variant border border-outline-variant"
            }`}
          >
            <span
              className="material-symbols-outlined text-[16px]"
              aria-hidden="true"
            >
              {visibleWidgets[id] ? "check" : "add"}
            </span>
            <span data-design-text-token="label-md">{WIDGET_LABELS[id]}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function UpNextCard({
  task,
  isLoading,
  isPending,
  span,
  visible,
  editMode,
  onStart,
  onDetails,
  onMove,
  onResize,
  onHide,
}: WidgetProps & {
  task: TaskPublic | null
  isLoading: boolean
  isPending: boolean
  onStart: () => void
  onDetails: () => void
}) {
  return (
    <article
      data-widget-id="up-next"
      data-span={span}
      data-component-id="card-action"
      data-component-type="card"
      data-component-variant="action"
      className={getWidgetClasses(
        "cadence-hero-gradient rounded-xl p-2xl border border-outline-variant cadence-card-shadow flex items-center justify-between gap-xl overflow-hidden",
        span,
        visible,
      )}
    >
      <WidgetEditBar
        id="up-next"
        span={span}
        editMode={editMode}
        onMove={onMove}
        onResize={onResize}
        onHide={onHide}
      />
      <div className="flex flex-col justify-between gap-lg flex-1 min-w-0">
        <div className="flex flex-col gap-sm">
          <div className="flex items-center gap-sm flex-wrap">
            <span
              className="inline-flex items-center px-md py-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-md"
              data-design-text-token="label-md"
            >
              Up next
            </span>
            <span
              className="font-label text-label-md text-on-surface-variant tabular-nums"
              data-design-text-token="label-md"
            >
              {task?.due_date
                ? new Intl.DateTimeFormat("en-US", {
                    month: "short",
                    day: "numeric",
                  }).format(new Date(task.due_date))
                : "Today"}
            </span>
          </div>
          <h2
            className="font-headline text-headline-lg text-on-surface text-balance"
            data-design-text-token="headline-lg"
          >
            {isLoading
              ? "Loading your next task..."
              : (task?.title ?? "Your day is open")}
          </h2>
          <p
            className="font-body text-body-md text-on-surface-variant text-pretty"
            data-design-text-token="body-md"
          >
            {task?.description?.trim() ||
              (task
                ? "Selected from your active tasks."
                : "No tasks are queued yet. Add one to get started.")}
          </p>
        </div>
        <footer className="flex items-center gap-md flex-wrap">
          <button
            data-component-id="button-primary"
            data-component-type="button"
            data-component-variant="primary"
            type="button"
            onClick={onStart}
            disabled={!task || isPending}
            className="inline-flex items-center justify-center gap-sm px-xl py-sm rounded-full bg-primary text-on-primary font-label text-label-lg hover:bg-violet-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent transition-colors duration-state-change ease-state-change disabled:opacity-60"
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              play_arrow
            </span>
            <span data-design-text-token="label-lg">Start</span>
          </button>
          <button
            data-component-id="button-secondary"
            data-component-type="button"
            data-component-variant="secondary"
            type="button"
            onClick={onDetails}
            disabled={!task}
            className="inline-flex items-center justify-center gap-sm px-xl py-sm rounded-full bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg hover:bg-primary-container hover:text-on-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent transition-colors duration-state-change ease-state-change disabled:opacity-60"
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              terminal
            </span>
            <span data-design-text-token="label-lg">Preparation</span>
          </button>
        </footer>
      </div>
      <div
        className="shrink-0 hidden sm:flex items-center justify-center w-32 h-32"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 160 160"
          className="w-full h-full drop-shadow-sm"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="blobGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#E6EEFF" />
              <stop offset="45%" stopColor="#8CB0FF" />
              <stop offset="100%" stopColor="#3B6DFF" />
            </radialGradient>
            <radialGradient id="blobCheek" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse
            cx="80"
            cy="142"
            rx="44"
            ry="8"
            fill="#2854E0"
            fillOpacity="0.14"
          />
          <path
            d="M80 20C115 20 138 46 138 82C138 118 118 134 80 134C42 134 22 118 22 82C22 46 45 20 80 20Z"
            fill="url(#blobGrad)"
          />
          <ellipse
            cx="56"
            cy="46"
            rx="18"
            ry="10"
            transform="rotate(-24 56 46)"
            fill="url(#blobCheek)"
          />
          <circle cx="64" cy="78" r="5" fill="#161F3D" />
          <circle cx="62.5" cy="76.2" r="1.6" fill="#FFFFFF" />
          <circle cx="96" cy="78" r="5" fill="#161F3D" />
          <circle cx="94.5" cy="76.2" r="1.6" fill="#FFFFFF" />
          <path
            d="M72 90C75 94 85 94 88 90"
            stroke="#161F3D"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M132 28L134.5 34L140.5 36.5L134.5 39L132 45L129.5 39L123.5 36.5L129.5 34L132 28Z"
            fill="#3B6DFF"
          />
        </svg>
      </div>
    </article>
  )
}

function FocusTimerCard({
  totalSeconds,
  secondsRemaining,
  ringOffset,
  streak,
  isRunning,
  isProfileLoading,
  span,
  visible,
  editMode,
  onToggle,
  onReset,
  onMove,
  onResize,
  onHide,
}: WidgetProps & {
  totalSeconds: number
  secondsRemaining: number
  ringOffset: number
  streak: number
  isRunning: boolean
  isProfileLoading: boolean
  onToggle: () => void
  onReset: () => void
}) {
  return (
    <article
      data-widget-id="focus-timer"
      data-span={span}
      data-component-id="card-elevated"
      data-component-type="card"
      data-component-variant="elevated"
      className={getWidgetClasses(
        "bg-surface-container-lowest rounded-xl p-xl border border-outline-variant cadence-card-shadow flex flex-col justify-between gap-md",
        span,
        visible,
      )}
    >
      <WidgetEditBar
        id="focus-timer"
        span={span}
        editMode={editMode}
        onMove={onMove}
        onResize={onResize}
        onHide={onHide}
      />
      <header className="flex items-center justify-between gap-md">
        <h2
          className="font-title text-title-lg text-on-surface"
          data-design-text-token="title-lg"
        >
          Focus timer
        </h2>
        <span
          className="px-md py-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm tabular-nums"
          data-design-text-token="label-sm"
        >
          {streak}-day streak
        </span>
      </header>

      <div className="flex flex-col gap-xs py-xs">
        <div className="flex items-center justify-between text-label-sm font-label text-on-surface-variant">
          <span>
            {isRunning
              ? "Deep work in progress"
              : "Click Start to begin a focus block"}
          </span>
          <span className="tabular-nums">
            {totalSeconds > 0
              ? Math.max(0, Math.min(100, Math.round(((totalSeconds - secondsRemaining) / totalSeconds) * 100)))
              : 0}
            %
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-surface-container overflow-hidden">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{
              width: `${
                totalSeconds > 0
                  ? Math.max(0, Math.min(100, Math.round(((totalSeconds - secondsRemaining) / totalSeconds) * 100)))
                  : 0
              }%`,
            }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-md">
        <div className="flex items-center gap-md">
          <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
            <svg
              className="w-14 h-14 -rotate-90"
              viewBox="0 0 96 96"
              aria-hidden="true"
            >
              <circle
                cx="48"
                cy="48"
                r="38"
                fill="none"
                stroke="var(--primary-container)"
                strokeWidth="9"
              />
              <circle
                id="timer-ring"
                cx="48"
                cy="48"
                r="38"
                fill="none"
                stroke="var(--violet-accent)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={TIMER_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <span
              id="timer-display"
              className="font-title text-title-sm text-on-surface tabular-nums absolute"
              data-design-text-token="title-sm"
            >
              {formatFocusTime(secondsRemaining)}
            </span>
          </div>
          <div className="flex flex-col">
            <span
              className="font-title text-title-sm text-on-surface"
              data-design-text-token="title-sm"
            >
              Focus session
            </span>
            <span
              className="font-body text-body-sm text-on-surface-variant"
              data-design-text-token="body-sm"
            >
              {formatMinutes(totalSeconds / 60)} per session
            </span>
          </div>
        </div>

        <div className="flex items-center gap-xs shrink-0">
          <button
            type="button"
            id="timer-toggle-btn"
            onClick={onToggle}
            disabled={isProfileLoading}
            className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-primary text-on-primary font-label text-label-md hover:bg-violet-accent transition-colors duration-state-change ease-state-change disabled:opacity-60"
          >
            <span
              id="timer-toggle-icon"
              className="material-symbols-outlined text-[16px]"
              aria-hidden="true"
            >
              {isRunning ? "pause" : "play_arrow"}
            </span>
            <span id="timer-toggle-text" data-design-text-token="label-md">
              {isRunning ? "Pause" : "Start"}
            </span>
          </button>
          <button
            type="button"
            id="timer-reset-btn"
            onClick={onReset}
            aria-label="Reset focus timer"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-low text-on-surface-variant border border-outline-variant hover:bg-primary-container hover:text-primary transition-colors duration-state-change ease-state-change"
          >
            <span
              className="material-symbols-outlined text-[16px]"
              aria-hidden="true"
            >
              refresh
            </span>
          </button>
        </div>
      </div>
    </article>
  )
}

function MonthlyProgressCard({
  percent,
  isLoading,
  hasError,
  completed,
  created,
  streak,
  plannedMinutes,
  monthLabel,
  onRetry,
  span,
  visible,
  editMode,
  onMove,
  onResize,
  onHide,
}: WidgetProps & {
  percent: number
  isLoading: boolean
  hasError: boolean
  completed: number
  created: number
  streak: number
  plannedMinutes: number
  monthLabel: string
  onRetry: () => void
}) {
  return (
    <article
      data-widget-id="monthly-progress"
      data-span={span}
      data-component-id="card-elevated"
      data-component-type="card"
      data-component-variant="elevated"
      className={getWidgetClasses(
        "bg-surface-container-lowest rounded-xl p-2xl border border-outline-variant cadence-card-shadow flex flex-col gap-lg",
        span,
        visible,
      )}
    >
      <WidgetEditBar
        id="monthly-progress"
        span={span}
        editMode={editMode}
        onMove={onMove}
        onResize={onResize}
        onHide={onHide}
      />
      <header className="flex items-center justify-between gap-md flex-wrap">
        <div className="flex items-center gap-sm">
          <h2
            className="font-headline text-headline-lg text-on-surface"
            data-design-text-token="headline-lg"
          >
            Monthly progress
          </h2>
          <span
            className="font-body text-body-md text-on-surface-variant"
            data-design-text-token="body-md"
          >
            {monthLabel}
          </span>
        </div>
        <span
          className="px-md py-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-lg tabular-nums"
          data-design-text-token="label-lg"
        >
          {isLoading ? "Loading" : `${percent}% complete`}
        </span>
      </header>

      <div
        className="w-full h-2.5 rounded-full bg-surface-container-high overflow-hidden"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Monthly completion rate ${percent}%`}
      >
        <div
          className="h-full rounded-full bg-violet-accent transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>

      {hasError ? (
        <div className="p-lg rounded-md bg-error-container text-on-error-container flex items-center justify-between gap-sm">
          <span className="font-body text-body-md">
            Progress data could not be loaded.
          </span>
          <button
            type="button"
            onClick={onRetry}
            className="font-label text-label-md underline"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-lg items-stretch">
          <div className="lg:col-span-6 grid grid-cols-3 gap-sm">
            <div className="p-lg rounded-md bg-surface-container-low flex flex-col justify-between gap-xs">
              <span
                className="font-body text-body-md text-on-surface-variant"
                data-design-text-token="body-md"
              >
                Completed this month
              </span>
              <span
                className="font-display text-display-lg-mobile text-on-surface tabular-nums"
                data-design-text-token="display-lg-mobile"
              >
                {isLoading ? "—" : completed}
              </span>
            </div>
            <div className="p-lg rounded-md bg-surface-container-low flex flex-col justify-between gap-xs">
              <span
                className="font-body text-body-md text-on-surface-variant"
                data-design-text-token="body-md"
              >
                Current streak
              </span>
              <span
                className="font-display text-display-lg-mobile text-primary tabular-nums"
                data-design-text-token="display-lg-mobile"
              >
                {isLoading ? "—" : `${streak} days`}
              </span>
            </div>
            <div className="p-lg rounded-md bg-surface-container-low flex flex-col justify-between gap-xs">
              <span
                className="font-body text-body-md text-on-surface-variant"
                data-design-text-token="body-md"
              >
                Planned work
              </span>
              <span
                className="font-display text-display-lg-mobile text-on-surface tabular-nums"
                data-design-text-token="display-lg-mobile"
              >
                {isLoading ? "—" : formatMinutes(plannedMinutes)}
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 p-lg rounded-md bg-surface-container-low border border-outline-variant flex flex-col justify-center gap-xs">
            <span
              className="font-title text-title-lg text-on-surface"
              data-design-text-token="title-lg"
            >
              Key achievements
            </span>
            <p
              className="font-body text-body-lg text-on-surface-variant text-pretty leading-relaxed"
              data-design-text-token="body-lg"
            >
              {isLoading
                ? "Loading your monthly activity."
                : created === 0 && completed === 0
                  ? "No completed tasks this month yet."
                  : `${completed} tasks completed from ${created} created this month.`}
            </p>
          </div>
        </div>
      )}
    </article>
  )
}

function PriorityTaskRow({
  task,
  onToggle,
  onAsk,
}: {
  task: TaskPublic
  onToggle: (task: TaskPublic) => void
  onAsk: (prompt: string) => void
}) {
  const done = isTaskComplete(task)
  const taskPriority = task.priority ?? "medium"
  const badgeClasses =
    taskPriority === "high" || taskPriority === "urgent"
      ? "bg-error-container text-on-error-container"
      : taskPriority === "medium"
        ? "bg-warning-container text-on-warning-container"
        : "bg-primary-container text-on-primary-container"

  return (
    <li className="task-row flex items-center justify-between gap-md p-md rounded-md bg-surface-container-low">
      <button
        type="button"
        data-task-done={done}
        onClick={() => onToggle(task)}
        aria-label={`${done ? "Mark incomplete" : "Mark complete"}: ${task.title}`}
        className="task-check-btn flex items-center gap-md min-w-0 flex-1 text-left"
      >
        <span
          className={`task-check-icon material-symbols-outlined text-[20px] shrink-0 ${
            done ? "text-primary" : "text-on-surface-variant"
          }`}
          style={{ fontVariationSettings: done ? "'FILL' 1" : "'FILL' 0" }}
          aria-hidden="true"
        >
          {done ? "check_box" : "check_box_outline_blank"}
        </span>
        <span
          className={`task-title font-title text-title-sm truncate ${
            done ? "text-on-surface-variant line-through" : "text-on-surface"
          }`}
          data-design-text-token="title-sm"
        >
          {task.title}
        </span>
      </button>
      <div className="flex items-center gap-sm shrink-0">
        {done ? (
          <span
            className="px-md py-xs rounded-full bg-success-container text-on-success-container font-label text-label-md"
            data-design-text-token="label-md"
          >
            Done
          </span>
        ) : (
          <>
            <button
              type="button"
              data-agent-prompt={`Help me make progress on ${task.title}`}
              onClick={() => onAsk(`Help me make progress on ${task.title}`)}
              className="agent-action-btn inline-flex items-center gap-xs px-md py-xs rounded-full bg-surface-container-lowest border border-outline-variant text-primary font-label text-label-sm hover:bg-primary-container transition-colors duration-state-change ease-state-change"
            >
              <span
                className="material-symbols-outlined text-[14px]"
                aria-hidden="true"
              >
                auto_awesome
              </span>
              <span data-design-text-token="label-sm">Ask Cadence</span>
            </button>
            <span
              className={`px-md py-xs rounded-full ${badgeClasses} font-label text-label-md`}
              data-design-text-token="label-md"
            >
              {formatPriority(task.priority)}
            </span>
          </>
        )}
      </div>
    </li>
  )
}

function PriorityTasksCard({
  tasks,
  activeCount,
  isLoading,
  isError,
  isPending,
  newTaskText,
  onNewTaskTextChange,
  onAddTask,
  onToggleTask,
  onAsk,
  span,
  visible,
  editMode,
  onMove,
  onResize,
  onHide,
}: WidgetProps & {
  tasks: TaskPublic[]
  activeCount: number
  isLoading: boolean
  isError: boolean
  isPending: boolean
  newTaskText: string
  onNewTaskTextChange: (value: string) => void
  onAddTask: (event: FormEvent<HTMLFormElement>) => void
  onToggleTask: (task: TaskPublic) => void
  onAsk: (prompt: string) => void
}) {
  return (
    <article
      data-widget-id="priority-tasks"
      data-span={span}
      data-component-id="card-elevated"
      data-component-type="card"
      data-component-variant="elevated"
      className={getWidgetClasses(
        "bg-surface-container-lowest rounded-xl p-2xl border border-outline-variant cadence-card-shadow flex flex-col justify-between gap-lg",
        span,
        visible,
        false,
      )}
    >
      <WidgetEditBar
        id="priority-tasks"
        span={span}
        editMode={editMode}
        onMove={onMove}
        onResize={onResize}
        onHide={onHide}
      />
      <div className="flex flex-col gap-md">
        <header className="flex items-center justify-between gap-md">
          <div className="flex items-center gap-sm">
            <h2
              className="font-title text-title-lg text-on-surface"
              data-design-text-token="title-lg"
            >
              Priority tasks
            </h2>
            <span
              className="inline-flex items-center gap-xs px-sm py-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm"
              data-design-text-token="label-sm"
            >
              <span
                className="material-symbols-outlined text-[13px]"
                aria-hidden="true"
              >
                bolt
              </span>
              Agentic
            </span>
          </div>
          <span
            id="tasks-remaining-count"
            className="font-body text-body-sm text-on-surface-variant tabular-nums"
            data-design-text-token="body-sm"
          >
            {isLoading ? "Loading" : `${activeCount} remaining`}
          </span>
        </header>

        <ul id="priority-tasks-list" className="flex flex-col gap-sm">
          {isError ? (
            <li className="p-md rounded-md bg-error-container text-on-error-container font-body text-body-md">
              Tasks could not be loaded.
            </li>
          ) : isLoading ? (
            <li className="p-md rounded-md bg-surface-container-low text-on-surface-variant font-body text-body-md">
              Loading your tasks...
            </li>
          ) : tasks.length === 0 ? (
            <li className="p-md rounded-md bg-surface-container-low text-on-surface-variant font-body text-body-md">
              No priority tasks yet.
            </li>
          ) : (
            tasks.map((task) => (
              <PriorityTaskRow
                key={task.id}
                task={task}
                onToggle={onToggleTask}
                onAsk={onAsk}
              />
            ))
          )}
        </ul>
      </div>

      <form
        id="add-task-form"
        onSubmit={onAddTask}
        className="flex items-center gap-sm rounded-full bg-surface-container-low border border-outline-variant pl-lg pr-xs py-xs focus-within:border-violet-accent focus-within:ring-2 focus-within:ring-primary-container"
      >
        <span
          className="material-symbols-outlined text-[18px] text-primary shrink-0"
          aria-hidden="true"
        >
          add_task
        </span>
        <input
          id="new-task-input"
          type="text"
          value={newTaskText}
          onChange={(event) => onNewTaskTextChange(event.target.value)}
          placeholder="Add a daily task..."
          aria-label="Add a daily task"
          className="w-full border-0 bg-transparent p-0 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!newTaskText.trim() || isPending}
          className="px-lg py-xs rounded-full bg-primary text-on-primary font-label text-label-md hover:bg-violet-accent shrink-0 transition-colors duration-state-change ease-state-change disabled:opacity-60"
        >
          <span data-design-text-token="label-md">
            {isPending ? "Adding" : "Add"}
          </span>
        </button>
      </form>
    </article>
  )
}

function DailyHabitsCard({
  tasks,
  isLoading,
  onToggleTask,
  onAsk,
  span,
  visible,
  editMode,
  onMove,
  onResize,
  onHide,
}: WidgetProps & {
  tasks: TaskPublic[]
  isLoading: boolean
  onToggleTask: (task: TaskPublic) => void
  onAsk: (prompt: string) => void
}) {
  const completedCount = tasks.filter(isTaskComplete).length
  return (
    <article
      data-widget-id="daily-habits"
      data-span={span}
      data-component-id="card-elevated"
      data-component-type="card"
      data-component-variant="elevated"
      className={getWidgetClasses(
        "bg-surface-container-lowest rounded-xl p-2xl border border-outline-variant cadence-card-shadow flex flex-col justify-between gap-lg",
        span,
        visible,
        false,
      )}
    >
      <WidgetEditBar
        id="daily-habits"
        span={span}
        editMode={editMode}
        onMove={onMove}
        onResize={onResize}
        onHide={onHide}
      />
      <header className="flex items-center justify-between gap-sm">
        <h2
          className="font-title text-title-lg text-on-surface whitespace-nowrap"
          data-design-text-token="title-lg"
        >
          Daily habits
        </h2>
        <span
          id="habits-summary"
          className="px-md py-xs rounded-full bg-success-container text-on-success-container font-label text-label-md tabular-nums shrink-0"
          data-design-text-token="label-md"
        >
          {isLoading ? "Loading" : `${completedCount} of ${tasks.length} done`}
        </span>
      </header>

      <ul className="flex flex-col gap-sm">
        {isLoading ? (
          <li className="p-sm rounded-md bg-surface-container-low font-body text-body-sm text-on-surface-variant">
            Loading tasks due today...
          </li>
        ) : tasks.length === 0 ? (
          <li className="p-sm rounded-md bg-surface-container-low font-body text-body-sm text-on-surface-variant">
            No tasks due today.
          </li>
        ) : (
          tasks.map((task) => {
            const done = isTaskComplete(task)
            return (
              <li
                key={task.id}
                className="flex items-center justify-between gap-sm p-sm rounded-md bg-surface-container-low"
              >
                <button
                  type="button"
                  data-habit-done={done}
                  onClick={() => onToggleTask(task)}
                  aria-label={`${done ? "Mark incomplete" : "Mark complete"}: ${task.title}`}
                  className="habit-btn flex items-center gap-sm min-w-0 flex-1 text-left"
                >
                  <span
                    className={`habit-icon material-symbols-outlined text-[20px] shrink-0 ${
                      done ? "text-primary" : "text-on-surface-variant"
                    }`}
                    style={{
                      fontVariationSettings: done ? "'FILL' 1" : "'FILL' 0",
                    }}
                    aria-hidden="true"
                  >
                    {done ? "check_circle" : "radio_button_unchecked"}
                  </span>
                  <span
                    className={`habit-title font-title text-title-sm truncate ${
                      done
                        ? "text-on-surface-variant line-through"
                        : "text-on-surface"
                    }`}
                    data-design-text-token="title-sm"
                  >
                    {task.title}
                  </span>
                </button>
                {done ? (
                  <span
                    className="px-sm py-xs rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0"
                    data-design-text-token="label-sm"
                  >
                    Done
                  </span>
                ) : (
                  <button
                    type="button"
                    data-agent-prompt={`Help me complete ${task.title}`}
                    onClick={() => onAsk(`Help me complete ${task.title}`)}
                    className="agent-action-btn inline-flex items-center gap-xs px-sm py-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm hover:bg-violet-soft shrink-0 transition-colors duration-state-change ease-state-change"
                  >
                    <span
                      className="material-symbols-outlined text-[14px]"
                      aria-hidden="true"
                    >
                      bolt
                    </span>
                    <span data-design-text-token="label-sm">Ask Cadence</span>
                  </button>
                )}
              </li>
            )
          })
        )}
      </ul>
    </article>
  )
}

function QuickNotesCard({
  notes,
  notesSaved,
  notesError,
  onNotesChange,
  onCreateTask,
  onAsk,
  span,
  visible,
  editMode,
  onMove,
  onResize,
  onHide,
}: WidgetProps & {
  notes: string
  notesSaved: boolean
  notesError: string | null
  onNotesChange: (value: string) => void
  onCreateTask: () => void
  onAsk: (prompt: string) => void
}) {
  const hasNotes = notes.trim().length > 0
  return (
    <article
      data-widget-id="quick-notes"
      data-span={span}
      data-component-id="card-elevated"
      data-component-type="card"
      data-component-variant="elevated"
      className={getWidgetClasses(
        "flex-1 bg-surface-container-lowest rounded-xl p-2xl border border-outline-variant cadence-card-shadow flex flex-col justify-between gap-lg",
        span,
        visible,
        true,
      )}
    >
      <WidgetEditBar
        id="quick-notes"
        span={span}
        editMode={editMode}
        onMove={onMove}
        onResize={onResize}
        onHide={onHide}
      />
      <div className="flex flex-col gap-md">
        <header className="flex items-center justify-between gap-sm">
          <div className="flex items-center gap-sm">
            <h2
              className="font-title text-title-lg text-on-surface"
              data-design-text-token="title-lg"
            >
              Quick notes
            </h2>
            <span
              className="font-body text-body-sm text-on-surface-variant"
              data-design-text-token="body-sm"
            >
              Snippets &amp; to-dos
            </span>
          </div>
          <span
            className="px-md py-xs rounded-full bg-success-container text-on-success-container font-label text-label-sm"
            data-design-text-token="label-sm"
          >
            {notesError ? "Not saved" : notesSaved ? "Saved" : "Saving"}
          </span>
        </header>
        <textarea
          id="quick-notes-input"
          value={notes}
          onChange={(event) => onNotesChange(event.target.value)}
          placeholder="Capture a snippet or to-do..."
          aria-label="Quick notes scratchpad for code snippets and to-dos"
          className="w-full min-h-[112px] resize-y rounded-md bg-surface-container-low border border-outline-variant p-md font-mono text-body-sm text-on-surface placeholder:text-on-surface-variant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-container"
        />
        {notesError && (
          <p
            role="alert"
            className="font-body text-body-sm text-on-error-container"
          >
            {notesError}
          </p>
        )}
        <div className="flex flex-col gap-sm">
          <span
            className="font-label text-label-md text-on-surface-variant"
            data-design-text-token="label-md"
          >
            Suggested executions from your notes
          </span>
          {hasNotes ? (
            <div
              id="notes-suggestions"
              className="flex flex-wrap items-center gap-sm"
            >
              <button
                type="button"
                onClick={onCreateTask}
                className="note-exec-btn inline-flex items-center gap-xs px-md py-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm hover:bg-violet-soft transition-colors duration-state-change ease-state-change"
              >
                <span
                  className="material-symbols-outlined text-[14px]"
                  aria-hidden="true"
                >
                  add_task
                </span>
                <span data-design-text-token="label-sm">
                  Create task from note
                </span>
              </button>
              <button
                type="button"
                onClick={() => onAsk(notes)}
                className="agent-action-btn inline-flex items-center gap-xs px-md py-xs rounded-full bg-surface-container-low border border-outline-variant text-on-surface font-label text-label-sm hover:bg-primary-container hover:text-on-primary-container transition-colors duration-state-change ease-state-change"
              >
                <span
                  className="material-symbols-outlined text-[14px] text-primary"
                  aria-hidden="true"
                >
                  auto_awesome
                </span>
                <span data-design-text-token="label-sm">
                  Ask Cadence about this note
                </span>
              </button>
            </div>
          ) : (
            <p className="font-body text-body-sm text-on-surface-variant">
              Add a note to see suggested actions.
            </p>
          )}
        </div>
      </div>
    </article>
  )
}

type WidgetProps = {
  span: WidgetSpan
  visible: boolean
  editMode: boolean
  onMove: (id: WidgetId, direction: WidgetOrder) => void
  onResize: (id: WidgetId) => void
  onHide: (id: WidgetId) => void
}

function AssistantPanel({
  assistantOpen,
  onboardingVisible,
  messages,
  assistantText,
  assistantError,
  isSending,
  voiceState,
  voiceLatencyMs,
  inputRef,
  onCollapse,
  onDismissOnboarding,
  onTextChange,
  onSubmit,
  onVoiceInput,
  onSuggestion,
}: {
  assistantOpen: boolean
  onboardingVisible: boolean
  messages: DashboardMessage[]
  assistantText: string
  assistantError: string | null
  isSending: boolean
  voiceState: "idle" | "listening" | "thinking" | "speaking" | "error"
  voiceLatencyMs: number | null
  inputRef: React.RefObject<HTMLInputElement | null>
  onCollapse: () => void
  onDismissOnboarding: () => void
  onTextChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onVoiceInput: () => void
  onSuggestion: (text: string) => void
}) {
  const voiceStatus =
    voiceState === "listening"
      ? "Listening…"
      : voiceState === "thinking"
        ? "Thinking…"
        : voiceState === "speaking"
          ? "Speaking…"
          : voiceState === "error"
            ? "Voice unavailable · You can type instead"
            : voiceLatencyMs === null
              ? "Voice ready · Watching your schedule"
              : `Voice ready · First audio ${Math.round(voiceLatencyMs)} ms`

  return (
    <aside
      id="assistant-panel"
      aria-label="Cadence AI Assistant"
      aria-hidden={!assistantOpen}
      inert={!assistantOpen}
      className={`${assistantOpen ? "" : "assistant-panel-collapsed"} h-screen min-h-0 w-[320px] shrink-0 bg-surface-container-lowest border-l border-outline-variant p-xl flex flex-col justify-between gap-lg transition-all duration-surface-enter ease-surface-enter overflow-hidden`}
    >
      <div className="flex flex-col gap-lg">
        <div className="flex items-center justify-between">
          <span
            className="font-label text-label-md text-on-surface-variant"
            data-design-text-token="label-md"
          >
            Cadence Assistant
          </span>
          <button
            type="button"
            id="collapse-assistant-btn"
            onClick={onCollapse}
            aria-label="Collapse assistant panel"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full text-on-surface-variant hover:bg-surface-container-low hover:text-primary transition-colors duration-state-change ease-state-change"
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              dock_to_right
            </span>
          </button>
        </div>

        <div className="flex flex-col items-center text-center gap-sm pt-xs">
          <div
            className="relative flex items-center justify-center w-20 h-20"
            aria-hidden="true"
          >
            <span
              className="absolute inset-0 rounded-full bg-primary-container/80 animate-ping"
              style={{ animationDuration: "2.8s" }}
            />
            <span className="relative flex items-center justify-center w-16 h-16 rounded-full bg-primary-container border border-outline-variant shadow-sm">
              <svg viewBox="0 0 80 80" className="w-14 h-14" aria-hidden="true">
                <defs>
                  <radialGradient id="agentOrbGrad" cx="34%" cy="28%" r="72%">
                    <stop offset="0%" stopColor="#E6EEFF" />
                    <stop offset="48%" stopColor="#8CB0FF" />
                    <stop offset="100%" stopColor="#2854E0" />
                  </radialGradient>
                </defs>
                <circle cx="40" cy="40" r="34" fill="url(#agentOrbGrad)" />
                <ellipse
                  cx="30"
                  cy="24"
                  rx="11"
                  ry="5"
                  transform="rotate(-22 30 24)"
                  fill="#FFFFFF"
                  fillOpacity="0.55"
                />
                <circle cx="31" cy="39" r="3.4" fill="#161F3D" />
                <circle cx="30" cy="37.8" r="1.1" fill="#FFFFFF" />
                <circle cx="49" cy="39" r="3.4" fill="#161F3D" />
                <circle cx="48" cy="37.8" r="1.1" fill="#FFFFFF" />
                <path
                  d="M34 48C36.5 51 43.5 51 46 48"
                  stroke="#161F3D"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
            </span>
            <span className="absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full bg-success border-2 border-surface-container-lowest" />
          </div>
          <span
            className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm"
            data-design-text-token="label-sm"
          >
            <span
              className="w-2 h-2 rounded-full bg-success"
              aria-hidden="true"
            />
            Proactive agent
          </span>
          <h2
            className="font-headline text-headline-md text-on-surface"
            data-design-text-token="headline-md"
          >
            Ready when you are.
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-sm">
          <button
            type="button"
            data-suggestion="Prioritize my afternoon tasks"
            onClick={() => onSuggestion("Prioritize my afternoon tasks")}
            className="suggestion-btn text-left rounded-md bg-surface-container-low p-md border border-outline-variant hover:border-violet-accent hover:bg-primary-container transition-colors duration-state-change ease-state-change flex items-center justify-between gap-sm"
          >
            <span
              className="font-title text-title-sm text-on-surface"
              data-design-text-token="title-sm"
            >
              Prioritize my afternoon tasks
            </span>
            <span
              className="material-symbols-outlined text-[18px] text-primary"
              aria-hidden="true"
            >
              arrow_forward
            </span>
          </button>
          <button
            type="button"
            data-suggestion="Protect a deep work block"
            onClick={() => onSuggestion("Protect a deep work block")}
            className="suggestion-btn text-left rounded-md bg-surface-container-low p-md border border-outline-variant hover:border-violet-accent hover:bg-primary-container transition-colors duration-state-change ease-state-change flex items-center justify-between gap-sm"
          >
            <span
              className="font-title text-title-sm text-on-surface"
              data-design-text-token="title-sm"
            >
              Protect a deep work block
            </span>
            <span
              className="material-symbols-outlined text-[18px] text-primary"
              aria-hidden="true"
            >
              arrow_forward
            </span>
          </button>
        </div>
      </div>

      <div
        id="chat-thread"
        aria-live="polite"
        className="flex-1 min-h-0 flex flex-col gap-md overflow-y-auto py-sm"
      >
        {messages.map((message) =>
          message.role === "user" ? (
            <div
              key={message.id}
              className="self-end max-w-[85%] rounded-lg rounded-br-sm bg-primary text-on-primary px-lg py-md"
            >
              <p
                className="font-body text-body-md"
                data-design-text-token="body-md"
              >
                {message.text}
              </p>
            </div>
          ) : (
            <div
              key={message.id}
              className="self-start w-full rounded-lg rounded-bl-sm bg-surface-container-low border border-outline-variant p-lg flex flex-col gap-md"
            >
              <p
                className="font-body text-body-md text-on-surface text-pretty"
                data-design-text-token="body-md"
              >
                {message.text}
              </p>
            </div>
          ),
        )}
        {assistantError && (
          <div
            role="alert"
            className="self-start w-full rounded-lg bg-error-container text-on-error-container border border-outline-variant p-lg"
          >
            <p className="font-body text-body-md">{assistantError}</p>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-sm">
        <div className="flex items-center gap-xs px-xs text-primary">
          <span
            className="material-symbols-outlined text-[16px]"
            aria-hidden="true"
          >
            graphic_eq
          </span>
          <span
            className="font-label text-label-md"
            data-design-text-token="label-md"
          >
            {voiceStatus}
          </span>
        </div>
        <form
          id="assistant-form"
          onSubmit={onSubmit}
          className="flex items-center gap-xs rounded-lg bg-surface-container-low border border-outline-variant pl-lg pr-sm py-sm cadence-card-shadow focus-within:border-violet-accent focus-within:ring-2 focus-within:ring-primary-container"
        >
          <input
            ref={inputRef}
            id="assistant-input"
            type="text"
            value={assistantText}
            onChange={(event) => onTextChange(event.target.value)}
            placeholder="Speak or ask Cadence..."
            aria-label="Speak or ask Cadence"
            className="w-full border-0 bg-transparent p-0 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
          />
          <button
            type="button"
            id="assistant-voice-btn"
            aria-label={
              voiceState === "idle" || voiceState === "error"
                ? "Start live voice"
                : "Stop live voice"
            }
            aria-pressed={voiceState !== "idle" && voiceState !== "error"}
            title={
              voiceState === "idle" || voiceState === "error"
                ? "Start live voice"
                : "Stop live voice"
            }
            onClick={onVoiceInput}
            className={`inline-flex items-center justify-center gap-1 h-9 px-3 rounded-full shrink-0 transition-colors duration-state-change ease-state-change ${
              voiceState !== "idle" && voiceState !== "error"
                ? "bg-primary text-on-primary animate-pulse"
                : "bg-primary-container text-primary hover:bg-violet-soft"
            }`}
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              {voiceState !== "idle" && voiceState !== "error"
                ? "stop_circle"
                : "graphic_eq"}
            </span>
            <span className="font-label text-label-sm">
              {voiceState !== "idle" && voiceState !== "error"
                ? "Live"
                : "Voice"}
            </span>
          </button>
          <button
            type="submit"
            aria-label="Send message"
            disabled={isSending}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-primary text-on-primary hover:bg-violet-accent shrink-0 transition-colors duration-state-change ease-state-change disabled:opacity-60"
          >
            <span
              className="material-symbols-outlined text-[18px]"
              aria-hidden="true"
            >
              arrow_upward
            </span>
          </button>
        </form>
      </div>

      {onboardingVisible && assistantOpen && (
        <section
          className="assistant-onboarding"
          aria-labelledby="assistant-onboarding-title"
        >
          <h2 id="assistant-onboarding-title">A quick note</h2>
          <p>
            I&apos;ll be hiding here next time. Tap the Cadence orb in the
            sidebar whenever you need me.
          </p>
          <button
            type="button"
            onClick={onDismissOnboarding}
            className="assistant-onboarding-dismiss"
          >
            Okay
          </button>
        </section>
      )}
    </aside>
  )
}

export function DashboardPage() {
  const queryClient = useQueryClient()
  const { user: currentUser } = useAuth()
  const {
    data: tasksData,
    isLoading: tasksLoading,
    isError: tasksError,
    refetch: refetchTasks,
  } = useTasks({ page_size: 100 })
  const {
    data: profile,
    isLoading: profileLoading,
    isError: profileError,
    refetch: refetchProfile,
  } = useProfile()
  const {
    data: analytics,
    isLoading: analyticsLoading,
    isError: analyticsError,
    refetch: refetchAnalytics,
  } = useAnalyticsOverview()
  const {
    data: trendData = [],
    isLoading: trendLoading,
    isError: trendError,
    refetch: refetchTrend,
  } = useAnalyticsTrend(31)

  const startTask = useStartTask()
  const completeTask = useCompleteTask()
  const updateTask = useUpdateTask()
  const createTask = useCreateTask()
  const parseTask = useParseTask()
  const voiceCommand = useVoiceCommand()
  const focusTimer = useFocusTimer()

  const [preferences] = usePreferences()
  const quietHoursActive = isQuietHoursActive(preferences)
  const [assistantOpen, setAssistantOpen] = useState(
    isAssistantOnboardingVisible,
  )
  const [onboardingVisible, setOnboardingVisible] = useState(
    isAssistantOnboardingVisible,
  )
  const [editMode, setEditMode] = useState(false)
  const [layout, setLayout] = useState(loadDashboardLayout)
  const { visibleWidgets, spans, topWidgetOrder, stackWidgetOrder } = layout
  const updateLayout = useCallback(
    (updater: (current: typeof layout) => typeof layout) => {
      setLayout((current) => {
        const next = updater(current)
        saveDashboardLayout(next)
        return next
      })
    },
    [],
  )
  const [commandText, setCommandText] = useState("")
  const [assistantText, setAssistantText] = useState("")
  const [newTaskText, setNewTaskText] = useState("")
  const [quickNotes, setQuickNotes] = useState("")
  const [notesLoaded, setNotesLoaded] = useState(false)
  const [notesSaved, setNotesSaved] = useState(true)
  const [notesError, setNotesError] = useState<string | null>(null)
  const [assistantError, setAssistantError] = useState<string | null>(null)
  const [messages, setMessages] = useState<DashboardMessage[]>([])
  const messageSequenceRef = useRef(0)
  const [focusSecondsRemaining, setFocusSecondsRemaining] = useState<
    number | null
  >(null)
  const [isFocusTimerRunning, setIsFocusTimerRunning] = useState(false)
  const [timerRingOffset, setTimerRingOffset] = useState(59.69)
  const [focusAssistantAfterOpen, setFocusAssistantAfterOpen] = useState(false)
  const [drawerTask, setDrawerTask] = useState<TaskPublic | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const orbRef = useRef<HTMLButtonElement>(null)
  const assistantInputRef = useRef<HTMLInputElement>(null)
  const appendMessage = useCallback(
    (role: DashboardMessage["role"], text: string) => {
      messageSequenceRef.current += 1
      setMessages((current) => [
        ...current,
        { id: messageSequenceRef.current, role, text },
      ])
    },
    [],
  )
  const liveVoice = useLiveVoiceAgent({
    onPartialTranscript: setAssistantText,
    onFinalTranscript: (text) => {
      setAssistantText("")
      setAssistantOpen(true)
      appendMessage("user", text)
    },
    onReply: (text) => {
      appendMessage("assistant", text)
      void queryClient.invalidateQueries({ queryKey: ["tasks"] })
      void queryClient.invalidateQueries({ queryKey: ["planner"] })
      void queryClient.invalidateQueries({ queryKey: ["analytics"] })
    },
    onError: setAssistantError,
  })
  const sessionMinutes = profile?.session_minutes ?? 25
  const totalFocusSeconds = sessionMinutes * 60
  const firstName = getFirstName(currentUser?.full_name)
  const tasks = tasksData?.data ?? []

  const prioritizedTasks = useMemo(
    () =>
      [...tasks].sort((a, b) => {
        const doneDiff = Number(isTaskComplete(a)) - Number(isTaskComplete(b))
        if (doneDiff !== 0) return doneDiff
        return getPriorityRank(b.priority) - getPriorityRank(a.priority)
      }),
    [tasks],
  )
  const activeTasks = useMemo(
    () => tasks.filter((task) => !isTaskComplete(task)),
    [tasks],
  )
  const dueTodayTasks = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    return tasks.filter((task) => isDueToday(task, today))
  }, [tasks])
  const nextTask =
    prioritizedTasks.find((task) => !isTaskComplete(task)) ?? null
  const currentDate = new Date()
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(currentDate)
  const monthKey = `${currentDate.getFullYear()}-${String(
    currentDate.getMonth() + 1,
  ).padStart(2, "0")}`
  const monthlyPoints = trendData.filter(
    (point) => point.date.slice(0, 7) === monthKey,
  )
  const monthlyCompleted = monthlyPoints.reduce(
    (total, point) => total + point.completed,
    0,
  )
  const monthlyCreated = monthlyPoints.reduce(
    (total, point) => total + point.created,
    0,
  )
  const monthlyDenominator = Math.max(monthlyCreated, monthlyCompleted)
  const monthlyPercent =
    monthlyDenominator === 0
      ? 0
      : Math.min(100, Math.round((monthlyCompleted / monthlyDenominator) * 100))
  const streak = useMemo(() => currentStreak(trendData), [trendData])
  const focusTime = focusSecondsRemaining ?? totalFocusSeconds

  useEffect(() => {
    if (focusTimer.isLoading) return
    if (focusTimer.data) {
      setFocusSecondsRemaining(focusTimer.data.remaining_seconds)
      setIsFocusTimerRunning(focusTimer.data.running_since !== null)
    } else {
      setFocusSecondsRemaining(totalFocusSeconds)
      setIsFocusTimerRunning(false)
      setTimerRingOffset(59.69)
    }
  }, [
    focusTimer.data?.id,
    focusTimer.data?.remaining_seconds,
    focusTimer.data?.running_since,
    focusTimer.isLoading,
    totalFocusSeconds,
    focusTimer.data,
  ])

  useEffect(() => {
    if (!isFocusTimerRunning) return
    const timerId = window.setInterval(() => {
      setFocusSecondsRemaining((remaining) =>
        Math.max(0, (remaining ?? totalFocusSeconds) - 1),
      )
    }, 1000)
    return () => window.clearInterval(timerId)
  }, [isFocusTimerRunning, totalFocusSeconds])

  useEffect(() => {
    if (focusSecondsRemaining === null) return
    if (focusSecondsRemaining === 0) {
      setIsFocusTimerRunning(false)
    }
    if (focusSecondsRemaining !== totalFocusSeconds) {
      const progress = 1 - focusSecondsRemaining / totalFocusSeconds
      setTimerRingOffset(TIMER_CIRCUMFERENCE * (1 - Math.max(0.25, progress)))
    }
  }, [focusSecondsRemaining, totalFocusSeconds])

  useEffect(() => {
    const syncLayout = () => setLayout(loadDashboardLayout())
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === DASHBOARD_LAYOUT_KEY) {
        syncLayout()
      }
    }
    const handleCustom = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail
      if (detail?.key === "*" || detail?.key === DASHBOARD_LAYOUT_KEY) {
        syncLayout()
      }
    }
    window.addEventListener("storage", handleStorage)
    window.addEventListener("cadence:customization-updated", handleCustom)
    return () => {
      window.removeEventListener("storage", handleStorage)
      window.removeEventListener("cadence:customization-updated", handleCustom)
    }
  }, [])

  useEffect(() => {
    if (
      focusSecondsRemaining !== 0 ||
      !focusTimer.data ||
      focusTimer.data.running_since === null
    ) {
      return
    }
    void focusTimer
      .controlSession("complete")
      .then(() => {
        if (preferences.timerAlerts && !isQuietHoursActive(preferences)) {
          toast.success("Focus session complete! Take a short break.")
        }
      })
      .catch(() => {
        toast.error("Could not save the completed focus session")
      })
  }, [
    focusSecondsRemaining,
    focusTimer.controlSession,
    focusTimer.data,
    preferences,
  ])

  useEffect(() => {
    if (assistantOpen && focusAssistantAfterOpen) {
      assistantInputRef.current?.focus()
      setFocusAssistantAfterOpen(false)
    }
  }, [assistantOpen, focusAssistantAfterOpen])

  useEffect(() => {
    try {
      const savedNotes = window.localStorage.getItem(DASHBOARD_NOTES_KEY)
      if (savedNotes !== null) setQuickNotes(savedNotes)
    } catch (error) {
      setNotesError(
        error instanceof Error ? error.message : "Could not read saved notes.",
      )
    } finally {
      setNotesLoaded(true)
    }
  }, [])

  useEffect(() => {
    if (!notesLoaded) return
    setNotesSaved(false)
    try {
      window.localStorage.setItem(DASHBOARD_NOTES_KEY, quickNotes)
      setNotesSaved(true)
      setNotesError(null)
    } catch (error) {
      setNotesError(
        error instanceof Error ? error.message : "Could not save your notes.",
      )
    }
  }, [notesLoaded, quickNotes])

  const showTaskDrawer = (task: TaskPublic | null) => {
    if (!task) return
    setDrawerTask(task)
    setDrawerOpen(true)
  }

  const toggleTask = (task: TaskPublic) => {
    if (isTaskComplete(task)) {
      updateTask.mutate({ id: task.id, body: { status: "todo" } })
    } else {
      completeTask.mutate(task.id)
    }
  }

  const handleCreateTask = (text: string, onSuccess?: () => void) => {
    const trimmed = text.trim()
    if (!trimmed) return
    parseTask.mutate(trimmed, {
      onSuccess: (parsed) => {
        createTask.mutate(
          {
            title: parsed.title,
            ...(parsed.estimated_minutes != null
              ? { estimated_minutes: parsed.estimated_minutes }
              : {}),
            priority: parsed.priority,
            due_date: parsed.due_date,
          },
          { onSuccess },
        )
      },
      onError: (error) => {
        toast.error(
          error instanceof Error ? error.message : "Could not parse this task.",
        )
      },
    })
  }

  const sendAssistantCommand = async (input: string) => {
    const text = input.trim()
    if (!text || voiceCommand.isPending) return
    appendMessage("user", text)
    setAssistantError(null)
    setAssistantText("")
    setCommandText("")
    setAssistantOpen(true)

    try {
      const response = await voiceCommand.mutateAsync({ transcript: text })
      appendMessage("assistant", response.reply_text)
    } catch (error) {
      setAssistantError(
        error instanceof Error
          ? error.message
          : "Cadence could not process that request.",
      )
    }
  }

  const submitCommand = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void sendAssistantCommand(commandText)
  }

  const submitAssistant = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void sendAssistantCommand(assistantText)
  }

  const toggleLiveVoice = () => {
    setAssistantOpen(true)
    if (
      liveVoice.isMicActive ||
      (liveVoice.state !== "idle" && liveVoice.state !== "error")
    ) {
      liveVoice.stop()
    } else {
      void liveVoice.start()
    }
  }

  const handleAssistantSuggestion = (text: string) => {
    void sendAssistantCommand(text)
  }

  const toggleWidget = (id: WidgetId) => {
    updateLayout((current) => ({
      ...current,
      visibleWidgets: {
        ...current.visibleWidgets,
        [id]: !current.visibleWidgets[id],
      },
    }))
  }

  const resizeWidget = (id: WidgetId) => {
    updateLayout((current) => ({
      ...current,
      spans: {
        ...current.spans,
        [id]: current.spans[id] === 5 ? 7 : current.spans[id] === 7 ? 12 : 5,
      },
    }))
  }

  const hideWidget = (id: WidgetId) => {
    updateLayout((current) => ({
      ...current,
      visibleWidgets: { ...current.visibleWidgets, [id]: false },
    }))
  }

  const swapVisibleInDirection = <T extends WidgetId>(
    order: T[],
    id: T,
    direction: WidgetOrder,
    visible: Record<WidgetId, boolean>,
  ): T[] => {
    const index = order.indexOf(id)
    if (index === -1) return order
    const step = direction === "previous" ? -1 : 1
    let target = index + step
    while (target >= 0 && target < order.length && !visible[order[target]]) {
      target += step
    }
    if (target < 0 || target >= order.length) {
      const fallback = index + step
      if (fallback < 0 || fallback >= order.length) return order
      target = fallback
    }
    const next = [...order]
    ;[next[index], next[target]] = [next[target], next[index]]
    return next
  }

  const moveWidget = (id: WidgetId, direction: WidgetOrder) => {
    if (id === "daily-habits" || id === "quick-notes") {
      updateLayout((current) => ({
        ...current,
        stackWidgetOrder: swapVisibleInDirection(
          current.stackWidgetOrder,
          id,
          direction,
          current.visibleWidgets,
        ),
      }))
      return
    }
    updateLayout((current) => ({
      ...current,
      topWidgetOrder: swapVisibleInDirection(
        current.topWidgetOrder,
        id,
        direction,
        current.visibleWidgets,
      ),
    }))
  }

  const resetLayout = () => {
    const defaults = getDefaultDashboardLayout()
    setLayout(defaults)
    saveDashboardLayout(defaults)
  }

  const handleNotificationsClick = () => {
    if (quietHoursActive) {
      toast.info("Quiet hours are active. Non-urgent nudges are muted.")
      return
    }
    if (preferences.morningBriefing) {
      toast.info(
        activeTasks.length > 0
          ? `${activeTasks.length} active task${activeTasks.length === 1 ? "" : "s"} queued today.`
          : "You're all caught up for today.",
      )
      return
    }
    toast.info("Morning briefing nudges are turned off in Settings.")
  }

  const toggleFocusTimer = async () => {
    try {
      if (focusTimer.data) {
        await focusTimer.controlSession(
          focusTimer.data.running_since ? "pause" : "resume",
        )
      } else {
        await focusTimer.startSession({
          targetMinutes: sessionMinutes,
          taskId: nextTask?.id,
        })
      }
    } catch {
      toast.error("Could not save the focus timer")
    }
  }

  const resetFocusTimer = async () => {
    try {
      if (focusTimer.data) {
        await focusTimer.controlSession("reset")
      } else {
        setFocusSecondsRemaining(totalFocusSeconds)
        setIsFocusTimerRunning(false)
        setTimerRingOffset(TIMER_CIRCUMFERENCE * 0.75)
      }
    } catch {
      toast.error("Could not reset the focus timer")
    }
  }

  const dismissOnboarding = () => {
    dismissAssistantOnboarding()
    setOnboardingVisible(false)
    setAssistantOpen(false)
    orbRef.current?.focus()
  }

  const openAssistant = () => {
    setAssistantOpen(true)
    setFocusAssistantAfterOpen(true)
  }

  const collapseAssistant = () => {
    setAssistantOpen(false)
    orbRef.current?.focus()
  }

  const handleNotesAction = () => {
    handleCreateTask(quickNotes)
  }

  const widgetProps = (id: WidgetId): WidgetProps => ({
    span: spans[id],
    visible: visibleWidgets[id],
    editMode,
    onMove: moveWidget,
    onResize: resizeWidget,
    onHide: hideWidget,
  })

  const renderTopWidget = (id: TopWidgetId): ReactNode => {
    switch (id) {
      case "up-next":
        return (
          <UpNextCard
            key={id}
            {...widgetProps(id)}
            task={nextTask}
            isLoading={tasksLoading}
            isPending={startTask.isPending}
            onStart={() => {
              if (nextTask) startTask.mutate(nextTask.id)
            }}
            onDetails={() => showTaskDrawer(nextTask)}
          />
        )
      case "focus-timer":
        return (
          <FocusTimerCard
            key={id}
            {...widgetProps(id)}
            totalSeconds={totalFocusSeconds}
            secondsRemaining={focusTime}
            ringOffset={timerRingOffset}
            streak={streak}
            isRunning={isFocusTimerRunning}
            isProfileLoading={
              profileLoading || focusTimer.isLoading || focusTimer.isPending
            }
            onToggle={toggleFocusTimer}
            onReset={resetFocusTimer}
          />
        )
      case "monthly-progress":
        return (
          <MonthlyProgressCard
            key={id}
            {...widgetProps(id)}
            percent={monthlyPercent}
            isLoading={analyticsLoading || trendLoading}
            hasError={analyticsError || trendError}
            completed={monthlyCompleted}
            created={monthlyCreated}
            streak={streak}
            plannedMinutes={analytics?.planned_minutes ?? 0}
            monthLabel={`${monthLabel} activity`}
            onRetry={() => {
              void refetchAnalytics()
              void refetchTrend()
            }}
          />
        )
      case "priority-tasks":
        return (
          <PriorityTasksCard
            key={id}
            {...widgetProps(id)}
            tasks={prioritizedTasks.slice(0, 4)}
            activeCount={activeTasks.length}
            isLoading={tasksLoading}
            isError={tasksError}
            isPending={parseTask.isPending || createTask.isPending}
            newTaskText={newTaskText}
            onNewTaskTextChange={setNewTaskText}
            onAddTask={(event) => {
              event.preventDefault()
              handleCreateTask(newTaskText, () => setNewTaskText(""))
            }}
            onToggleTask={toggleTask}
            onAsk={(prompt) => void sendAssistantCommand(prompt)}
          />
        )
    }
  }

  const renderStackWidget = (id: StackWidgetId): ReactNode => {
    if (id === "daily-habits") {
      return (
        <DailyHabitsCard
          key={id}
          {...widgetProps(id)}
          tasks={dueTodayTasks}
          isLoading={tasksLoading}
          onToggleTask={toggleTask}
          onAsk={(prompt) => void sendAssistantCommand(prompt)}
        />
      )
    }
    return (
      <QuickNotesCard
        key={id}
        {...widgetProps(id)}
        notes={quickNotes}
        notesSaved={notesSaved}
        notesError={notesError}
        onNotesChange={setQuickNotes}
        onCreateTask={handleNotesAction}
        onAsk={(prompt) => void sendAssistantCommand(prompt)}
      />
    )
  }

  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link
        rel="preconnect"
        href="https://fonts.gstatic.com"
        crossOrigin="anonymous"
      />
      <link
        href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap"
        rel="stylesheet"
      />
      <link
        href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&display=swap"
        rel="stylesheet"
      />
      <link
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block"
        rel="stylesheet"
      />
      <div className="cadence-dashboard-page cadence-canvas-bg text-on-surface font-body antialiased selection:bg-primary-container selection:text-on-primary-container h-screen min-h-0 flex w-full overflow-hidden">
        <DashboardSidebar
          assistantOpen={assistantOpen}
          onToggleAssistant={() => setAssistantOpen((open) => !open)}
          orbRef={orbRef}
        />

        <main className="h-screen min-h-0 flex-1 min-w-0 overflow-y-auto overscroll-contain workspace-scrollbar-hidden px-3xl py-2xl flex flex-col gap-2xl">
          <DashboardHeader
            firstName={firstName}
            editMode={editMode}
            assistantOpen={assistantOpen}
            quietHoursActive={quietHoursActive}
            commandText={commandText}
            onCommandTextChange={setCommandText}
            onCommandSubmit={submitCommand}
            onToggleEdit={() => setEditMode((current) => !current)}
            onOpenAssistant={openAssistant}
            onNotificationsClick={handleNotificationsClick}
            onVoiceInput={toggleLiveVoice}
          />

          <DashboardCustomizeTray
            editMode={editMode}
            visibleWidgets={visibleWidgets}
            onToggleWidget={toggleWidget}
            onReset={resetLayout}
          />

          <section
            id="bento-grid"
            aria-label="Developer planning overview"
            className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-stretch"
          >
            {topWidgetOrder.map(renderTopWidget)}
            <div
              className={`${
                stackWidgetOrder.some(
                  (id) => visibleWidgets[id] && spans[id] === 12,
                )
                  ? SPAN_CLASSES[12]
                  : stackWidgetOrder.some(
                        (id) => visibleWidgets[id] && spans[id] === 7,
                      )
                    ? SPAN_CLASSES[7]
                    : SPAN_CLASSES[5]
              } min-w-0 flex flex-col gap-xl ${
                stackWidgetOrder.every((id) => !visibleWidgets[id])
                  ? "hidden"
                  : ""
              }`}
            >
              {stackWidgetOrder.map(renderStackWidget)}
            </div>
          </section>
        </main>

        <AssistantPanel
          assistantOpen={assistantOpen}
          onboardingVisible={onboardingVisible}
          messages={messages}
          assistantText={assistantText}
          assistantError={assistantError}
          isSending={voiceCommand.isPending}
          voiceState={liveVoice.state}
          voiceLatencyMs={liveVoice.latencyMs}
          inputRef={assistantInputRef}
          onCollapse={collapseAssistant}
          onDismissOnboarding={dismissOnboarding}
          onTextChange={setAssistantText}
          onSubmit={submitAssistant}
          onVoiceInput={toggleLiveVoice}
          onSuggestion={handleAssistantSuggestion}
        />

        {profileError && (
          <div
            role="alert"
            className="fixed bottom-4 left-24 z-[110] rounded-md border border-error-container bg-surface-container-lowest p-md text-on-error-container shadow-md"
          >
            <span>Profile data could not be loaded.</span>
            <button
              type="button"
              className="ml-md underline"
              onClick={() => void refetchProfile()}
            >
              Retry
            </button>
          </div>
        )}
        {tasksError && (
          <div
            role="alert"
            className="fixed bottom-4 left-24 z-[110] rounded-md border border-error-container bg-surface-container-lowest p-md text-on-error-container shadow-md"
          >
            <span>Task data could not be loaded.</span>
            <button
              type="button"
              className="ml-md underline"
              onClick={() => void refetchTasks()}
            >
              Retry
            </button>
          </div>
        )}

        <TaskDrawer
          task={drawerTask}
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
        />
      </div>
    </>
  )
}
