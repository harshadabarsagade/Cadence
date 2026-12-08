import { Link, useRouterState } from "@tanstack/react-router"
import { type FormEvent, type ReactNode, useRef, useState } from "react"
import { useVoiceCommand } from "@/hooks/useAssistant"
import useAuth from "@/hooks/useAuth"
import { useLiveVoiceAgent } from "@/hooks/useLiveVoiceAgent"

const navigation = [
  { href: "/dashboard", icon: "home", label: "Home" },
  { href: "/tasks", icon: "check_circle", label: "Tasks" },
  { href: "/planner", icon: "calendar_month", label: "Planner" },
  { href: "/insights", icon: "bar_chart", label: "Insights" },
  { href: "/assistant", icon: "auto_awesome", label: "Assistant" },
  { href: "/settings", icon: "settings", label: "Settings" },
] as const

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return "Good morning"
  if (hour < 17) return "Good afternoon"
  return "Good evening"
}

function firstName(fullName?: string | null): string {
  return fullName?.trim().split(/\s+/)[0] || "there"
}

export function StitchAppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const name = firstName(user?.full_name)
  const [assistantOpen, setAssistantOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      window.localStorage.getItem("cadence-assistant-onboarding-dismissed") !==
        "true",
  )
  const [showAssistantNote, setShowAssistantNote] = useState(
    () =>
      typeof window !== "undefined" &&
      window.localStorage.getItem("cadence-assistant-onboarding-dismissed") !==
        "true",
  )
  const [message, setMessage] = useState("")
  const [reply, setReply] = useState("")
  const orbRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const voiceCommand = useVoiceCommand()

  const voice = useLiveVoiceAgent({
    onPartialTranscript: setMessage,
    onFinalTranscript: setMessage,
    onReply: setReply,
    onError: setReply,
  })

  const submitMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const transcript = message.trim()
    if (!transcript || voiceCommand.isPending) return
    try {
      const result = await voiceCommand.mutateAsync({ transcript })
      setReply(result.reply_text)
      setMessage("")
    } catch (error) {
      setReply(
        error instanceof Error ? error.message : "Could not process request.",
      )
    }
  }

  const dismissAssistantNote = () => {
    window.localStorage.setItem(
      "cadence-assistant-onboarding-dismissed",
      "true",
    )
    setShowAssistantNote(false)
    setAssistantOpen(false)
    orbRef.current?.focus()
  }

  const sendPreset = async () => {
    try {
      const result = await voiceCommand.mutateAsync({
        transcript: "Protect 2 hours of deep work tomorrow",
      })
      setReply(result.reply_text)
    } catch (error) {
      setReply(
        error instanceof Error ? error.message : "Could not process request.",
      )
    }
  }

  return (
    <div className="cadence-dashboard-page cadence-canvas-bg flex h-screen min-h-0 w-full overflow-hidden">
      <aside
        aria-label="Primary navigation"
        className="z-20 flex h-screen min-h-0 w-20 shrink-0 flex-col items-center justify-between overflow-hidden border-r border-outline-variant bg-surface-container-lowest px-sm py-2xl"
      >
        <div className="flex w-full flex-col items-center gap-2xl">
          <Link
            to="/dashboard"
            aria-label="Cadence Home"
            className="flex h-11 w-11 items-center justify-center rounded-md transition-opacity hover:opacity-95"
          >
            <img
              src="/images/logo-icon-smartassistant-webflow-template.png"
              alt="Cadence"
              className="h-11 w-11 object-contain"
            />
          </Link>
          <nav className="flex w-full flex-col items-center gap-md">
            {navigation.map((item) => {
              const active =
                pathname === item.href ||
                (item.href === "/tasks" && pathname.startsWith("/tasks/"))
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={item.label}
                  className={`group relative flex h-12 w-12 items-center justify-center rounded-md transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent ${
                    active
                      ? "bg-primary-container text-primary"
                      : "text-on-surface-variant hover:bg-surface-container-low hover:text-primary"
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-[22px]"
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span className="pointer-events-none absolute left-14 z-30 whitespace-nowrap rounded-full bg-on-surface px-md py-xs font-label text-label-md text-surface-container-lowest opacity-0 shadow-md transition-opacity duration-state-change ease-state-change group-hover:opacity-100">
                    {item.label}
                  </span>
                </Link>
              )
            })}
          </nav>
        </div>
        <div className="group relative flex items-center justify-center">
          <button
            ref={orbRef}
            type="button"
            aria-label="Toggle Cadence Assistant"
            aria-expanded={assistantOpen}
            onClick={() => setAssistantOpen((open) => !open)}
            className="cadence-orb h-11 w-11 rounded-full transition-transform duration-state-change ease-state-change hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-accent focus-visible:ring-offset-2"
          />
          <span className="pointer-events-none absolute left-14 whitespace-nowrap rounded-full bg-on-surface px-md py-xs font-label text-label-md text-surface-container-lowest opacity-0 shadow-md transition-opacity group-hover:opacity-100">
            Open Assistant
          </span>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col gap-2xl overflow-y-auto px-3xl py-2xl">
        <header className="flex items-center justify-between gap-lg">
          <div className="flex items-center gap-md">
            <span
              role="img"
              aria-label={name}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-outline-variant bg-primary-container font-title text-title-md text-primary shadow-sm"
            >
              {name.charAt(0).toUpperCase()}
            </span>
            <span className="font-title text-title-md text-on-surface">
              {greeting()}, {name}
            </span>
          </div>
          <div className="flex items-center gap-sm">
            {pathname === "/tasks" && !assistantOpen && (
              <button
                type="button"
                onClick={() => setAssistantOpen(true)}
                className="inline-flex items-center gap-sm rounded-full border border-outline-variant bg-surface-container-lowest px-lg py-sm font-label text-label-md text-on-surface transition-colors hover:bg-primary-container hover:text-on-primary-container"
              >
                <span className="cadence-orb inline-block h-4 w-4 rounded-full" />
                Ask Cadence
              </button>
            )}
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setReply("You’re all caught up.")}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-outline-variant bg-surface-container-lowest text-on-surface-variant transition-colors hover:bg-primary-container hover:text-primary"
            >
              <span className="material-symbols-outlined text-[20px]">
                notifications
              </span>
              <span
                className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-violet-accent"
                aria-hidden="true"
              />
            </button>
          </div>
        </header>
        {children}
      </main>

      <aside
        id="assistant-panel"
        aria-label="Cadence AI Assistant"
        aria-hidden={!assistantOpen}
        inert={!assistantOpen}
        className={`relative flex min-h-0 shrink-0 flex-col justify-between gap-lg overflow-hidden border-l border-outline-variant bg-surface-container-lowest p-xl transition-[flex-basis,width,padding,border-left-width,opacity,transform] duration-surface-enter ${
          assistantOpen
            ? "w-[320px] basis-[320px]"
            : "assistant-panel-collapsed"
        }`}
      >
        <div className="flex flex-col gap-lg">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-on-surface-variant">
              Cadence Assistant
            </span>
            <button
              type="button"
              aria-label="Collapse assistant panel"
              onClick={() => {
                setAssistantOpen(false)
                orbRef.current?.focus()
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-low hover:text-primary"
            >
              <span className="material-symbols-outlined text-[18px]">
                dock_to_right
              </span>
            </button>
          </div>
          <div className="flex flex-col items-center gap-sm pt-xs text-center">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full border border-outline-variant bg-primary-container shadow-sm">
                <svg
                  viewBox="0 0 80 80"
                  className="h-14 w-14"
                  aria-hidden="true"
                >
                  <defs>
                    <radialGradient
                      id="agentOrbGradient"
                      cx="34%"
                      cy="28%"
                      r="72%"
                    >
                      <stop offset="0%" stopColor="#E6EEFF" />
                      <stop offset="48%" stopColor="#8CB0FF" />
                      <stop offset="100%" stopColor="#2854E0" />
                    </radialGradient>
                  </defs>
                  <circle
                    cx="40"
                    cy="40"
                    r="34"
                    fill="url(#agentOrbGradient)"
                  />
                  <ellipse
                    cx="30"
                    cy="24"
                    rx="11"
                    ry="5"
                    transform="rotate(-22 30 24)"
                    fill="#fff"
                    fillOpacity="0.55"
                  />
                  <circle cx="31" cy="39" r="3.4" fill="#161F3D" />
                  <circle cx="30" cy="37.8" r="1.1" fill="#fff" />
                  <circle cx="49" cy="39" r="3.4" fill="#161F3D" />
                  <circle cx="48" cy="37.8" r="1.1" fill="#fff" />
                  <path
                    d="M34 48C36.5 51 43.5 51 46 48"
                    stroke="#161F3D"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
              </span>
              <span className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-full border-2 border-surface-container-lowest bg-success" />
            </div>
            <span className="inline-flex items-center gap-xs rounded-full bg-primary-container px-md py-xs font-label text-label-sm text-on-primary-container">
              <span className="h-2 w-2 rounded-full bg-success" />
              Proactive agent
            </span>
            <h2 className="font-headline text-headline-md text-on-surface">
              Ready when you are, {name}.
            </h2>
          </div>
          <button
            type="button"
            onClick={sendPreset}
            disabled={voiceCommand.isPending}
            className="flex items-center justify-between gap-sm rounded-md border border-outline-variant bg-surface-container-low p-md text-left transition-colors hover:border-violet-accent hover:bg-primary-container disabled:opacity-60"
          >
            <span className="font-title text-title-sm text-on-surface">
              Protect 2h deep work tomorrow
            </span>
            <span className="material-symbols-outlined text-[18px] text-primary">
              arrow_forward
            </span>
          </button>
          {reply && (
            <p className="rounded-md bg-surface-container-low p-md font-body text-body-sm text-on-surface-variant">
              {reply}
            </p>
          )}
          {showAssistantNote && (
            <section
              className="assistant-onboarding"
              aria-labelledby="assistant-onboarding-title"
            >
              <h2 id="assistant-onboarding-title">A quick note</h2>
              <p>
                I’ll be hiding here next time. Tap the Cadence orb in the
                sidebar whenever you need me.
              </p>
              <button
                type="button"
                className="assistant-onboarding-dismiss"
                onClick={dismissAssistantNote}
              >
                Okay
              </button>
            </section>
          )}
        </div>
        <div className="flex flex-col gap-sm">
          <div className="flex items-center gap-xs px-xs text-primary">
            <span className="material-symbols-outlined text-[16px]">
              graphic_eq
            </span>
            <span className="font-label text-label-md">
              {voice.state === "listening"
                ? "Listening"
                : voice.state === "thinking"
                  ? "Thinking"
                  : voice.state === "speaking"
                    ? "Speaking"
                    : "Voice ready"}
            </span>
          </div>
          <form
            onSubmit={submitMessage}
            className="flex items-center gap-xs rounded-lg border border-outline-variant bg-surface-container-low py-sm pl-lg pr-sm shadow-sm"
          >
            <input
              ref={inputRef}
              type="text"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Speak or ask Cadence..."
              aria-label="Speak or ask Cadence"
              className="w-full border-0 bg-transparent p-0 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-0"
            />
            <button
              type="button"
              aria-label={
                voice.isMicActive ? "Stop voice input" : "Voice input"
              }
              onClick={() =>
                voice.isMicActive ? voice.stop() : void voice.start()
              }
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-container text-primary"
            >
              <span className="material-symbols-outlined text-[18px]">
                {voice.isMicActive ? "stop" : "mic"}
              </span>
            </button>
            <button
              type="submit"
              aria-label="Send message"
              disabled={!message.trim() || voiceCommand.isPending}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]">
                arrow_upward
              </span>
            </button>
          </form>
        </div>
      </aside>
    </div>
  )
}
