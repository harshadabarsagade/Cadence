import { Link } from "@tanstack/react-router"
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Mic,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react"
import { useState } from "react"

import { Logo } from "@/components/Common/Logo"
import { GetFamiliarModal } from "@/components/Landing/GetFamiliarModal"
import { Button } from "@/components/ui/button"
import type { ProfileExtractResult } from "@/hooks/useProfile"

const DEFAULT_CATEGORIES = ["Deep Work", "Code Review", "Planning"]
const DEFAULT_TASKS = [
  {
    title: "Ship core API integration",
    meta: "60m · Morning peak",
    priority: "High",
  },
  {
    title: "Review pull requests",
    meta: "30m · Midday",
    priority: "Medium",
  },
  {
    title: "Plan tomorrow's capacity",
    meta: "15m · Wrap-up",
    priority: "Low",
  },
]

export function LandingPage() {
  const [modalOpen, setModalOpen] = useState(false)
  const [liveName, setLiveName] = useState("")
  const [preview, setPreview] = useState<ProfileExtractResult | null>(null)

  const displayName = preview?.name || liveName.trim() || "there"
  const categories =
    preview?.focus_categories && preview.focus_categories.length > 0
      ? preview.focus_categories
      : DEFAULT_CATEGORIES
  const phoneTasks =
    preview?.starter_tasks && preview.starter_tasks.length > 0
      ? preview.starter_tasks.map((t) => ({
          title: t.title,
          meta: `${t.estimated_minutes}m · ${t.category}`,
          priority: t.priority.charAt(0).toUpperCase() + t.priority.slice(1),
        }))
      : DEFAULT_TASKS

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2">
            <Logo />
          </Link>
          <nav className="hidden md:flex items-center gap-8 text-sm text-muted-foreground">
            <a
              href="#features"
              className="hover:text-foreground transition-colors"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="hover:text-foreground transition-colors"
            >
              How it works
            </a>
            <a
              href="#privacy"
              className="hover:text-foreground transition-colors"
            >
              Privacy & AI
            </a>
          </nav>
          <div className="flex items-center gap-2.5">
            <Button asChild variant="ghost" size="sm" className="rounded-[8px]">
              <Link to="/login">Log in</Link>
            </Button>
            <Button
              size="sm"
              onClick={() => setModalOpen(true)}
              className="rounded-[8px]"
            >
              Get familiar
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <Sparkles className="size-3.5 text-primary" />
                <span>Calm, capacity-aware planning</span>
              </div>

              <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl tracking-tight text-foreground leading-[1.08]">
                Plan the work that fits your day—not an endless backlog.
              </h1>

              <p className="max-w-xl text-base sm:text-lg text-muted-foreground leading-relaxed">
                Cadence learns your energy peak, respects your daily capacity,
                and turns scattered tasks into a realistic, calm daily plan.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  size="lg"
                  onClick={() => setModalOpen(true)}
                  className="rounded-[10px] gap-2 px-6"
                >
                  Get familiar
                  <ArrowRight className="size-4" />
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="rounded-[10px] px-6"
                >
                  <Link to="/signup">Create free account</Link>
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5 text-primary" />
                  Works offline-first with deterministic rules
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Mic className="size-3.5 text-primary" />
                  Voice capture in English & Hindi
                </span>
              </div>
            </div>

            {/* Interactive Phone Mockup */}
            <div className="lg:col-span-5 flex justify-center">
              <div className="w-full max-w-[330px] rounded-[28px] border border-border bg-card p-5 shadow-lg">
                <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-border" />
                <div className="space-y-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs text-muted-foreground">Today</p>
                      <h2 className="font-serif text-2xl text-foreground">
                        Hey {displayName}!
                      </h2>
                    </div>
                    <span className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-foreground">
                      {preview
                        ? `${Math.round(preview.daily_capacity_minutes / 60)}h cap`
                        : "6h cap"}
                    </span>
                  </div>

                  {/* Category chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {categories.map((cat) => (
                      <span
                        key={cat}
                        className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-foreground"
                      >
                        {cat}
                      </span>
                    ))}
                  </div>

                  {/* Capacity progress */}
                  <div className="rounded-[10px] bg-background p-3 border border-border space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Daily load</span>
                      <span className="font-medium text-foreground">
                        72% fit
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
                      <div className="h-full w-[72%] rounded-full bg-primary transition-all" />
                    </div>
                  </div>

                  {/* Tasks */}
                  <div className="space-y-2">
                    {phoneTasks.map((task) => (
                      <div
                        key={task.title}
                        className="rounded-[10px] border border-border bg-background p-3 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-foreground truncate">
                            {task.title}
                          </p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {task.meta}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md bg-secondary px-2 py-0.5 text-[10px] font-medium text-foreground">
                          {task.priority}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section
          id="features"
          className="border-t border-border bg-card/50 py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-serif text-3xl text-foreground">
                Designed for realistic days
              </h2>
              <p className="text-muted-foreground">
                Every feature in Cadence is built to reduce overwhelm and keep
                your highest-impact work moving.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              <div className="rounded-[12px] border border-border bg-card p-6 space-y-3">
                <CalendarClock className="size-6 text-primary" />
                <h3 className="font-medium text-foreground">
                  Capacity-aware scheduling
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Automatically places deep work in your energy peak, splits
                  oversized tasks into focus blocks, and flags overflow before
                  you burn out.
                </p>
              </div>
              <div className="rounded-[12px] border border-border bg-card p-6 space-y-3">
                <Target className="size-6 text-primary" />
                <h3 className="font-medium text-foreground">
                  Explainable priority scoring
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  A trained priority model scores urgency and effort, with clear
                  human-readable reasons you can override anytime.
                </p>
              </div>
              <div className="rounded-[12px] border border-border bg-card p-6 space-y-3">
                <ShieldCheck className="size-6 text-primary" />
                <h3 className="font-medium text-foreground">
                  AI with reliable fallback
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Uses Gemini when configured and seamlessly falls back to
                  deterministic English rules when offline or unconfigured.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how-it-works"
          className="py-16 mx-auto max-w-6xl px-4 sm:px-6"
        >
          <h2 className="font-serif text-3xl text-foreground mb-8">
            Three steps to a calmer week
          </h2>
          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Get familiar",
                desc: "Tell Cadence your role and focus in one sentence—by typing or voice.",
              },
              {
                step: "02",
                title: "Set your rhythm",
                desc: "Confirm your work hours, daily capacity, energy peak, and coaching tone.",
              },
              {
                step: "03",
                title: "Execute Today",
                desc: "Work through a realistic plan with clear blocks and zero backlog guilt.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-[12px] border border-border bg-card p-6 space-y-2"
              >
                <span className="text-xs font-semibold tracking-wider text-primary">
                  STEP {item.step}
                </span>
                <h3 className="font-medium text-foreground">{item.title}</h3>
                <p className="text-sm text-muted-foreground">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Privacy / Trust */}
        <section
          id="privacy"
          className="border-t border-border bg-card/50 py-12"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="space-y-1">
              <h3 className="font-serif text-2xl text-foreground">
                Your data stays yours
              </h3>
              <p className="text-sm text-muted-foreground">
                Export all your tasks, projects, and profile as JSON anytime, or
                reset your profile in one click.
              </p>
            </div>
            <Button
              onClick={() => setModalOpen(true)}
              className="rounded-[8px] shrink-0"
            >
              Try Get familiar
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        Cadence · Personal Productivity & Capacity Planner
      </footer>

      <GetFamiliarModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        onNameChange={setLiveName}
        onPreviewReady={setPreview}
      />
    </div>
  )
}
