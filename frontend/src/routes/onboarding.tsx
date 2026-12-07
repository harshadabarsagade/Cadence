import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router"
import { Check, ChevronLeft, ChevronRight, Sparkles } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"

import { TasksService } from "@/client"
import { Logo } from "@/components/Common/Logo"
import { VoiceInputControl } from "@/components/Common/VoiceInputControl"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { isLoggedIn } from "@/hooks/useAuth"
import {
  type CoachingTone,
  clearOnboardingDraft,
  type EnergyPeak,
  loadOnboardingDraft,
  type StarterTaskPreview,
  useExtractProfilePreview,
  useProfile,
  useUpdateProfile,
} from "@/hooks/useProfile"

export const Route = createFileRoute("/onboarding")({
  beforeLoad: () => {
    if (!isLoggedIn()) {
      throw redirect({ to: "/login" })
    }
  },
  component: OnboardingPage,
  head: () => ({
    meta: [{ title: "Onboarding — Cadence" }],
  }),
})

const STEPS = ["Review", "Rhythm", "Tone", "Starter Tasks"] as const
const DAYS = [
  { id: 0, label: "Mon" },
  { id: 1, label: "Tue" },
  { id: 2, label: "Wed" },
  { id: 3, label: "Thu" },
  { id: 4, label: "Fri" },
  { id: 5, label: "Sat" },
  { id: 6, label: "Sun" },
]

function OnboardingPage() {
  const navigate = useNavigate()
  const { data: existingProfile } = useProfile()
  const updateProfile = useUpdateProfile()
  const extractMutation = useExtractProfilePreview(false)

  const [step, setStep] = useState(0)
  const [role, setRole] = useState("developer")
  const [aboutText, setAboutText] = useState("")
  const [goalsText, setGoalsText] = useState("")
  const [categoriesText, setCategoriesText] = useState("")
  const [workDays, setWorkDays] = useState<number[]>([0, 1, 2, 3, 4])
  const [workStart, setWorkStart] = useState("09:00")
  const [workEnd, setWorkEnd] = useState("18:00")
  const [dailyCapacityMinutes, setDailyCapacityMinutes] = useState(360)
  const [energyPeak, setEnergyPeak] = useState<EnergyPeak>("morning")
  const [sessionMinutes, setSessionMinutes] = useState(45)
  const [coachingTone, setCoachingTone] = useState<CoachingTone>("calm")
  const [starterTasks, setStarterTasks] = useState<
    (StarterTaskPreview & { selected: boolean })[]
  >([
    {
      title: "Plan top 3 priorities for today",
      estimated_minutes: 30,
      priority: "high",
      category: "Planning",
      selected: true,
    },
    {
      title: "Deep focus block on main project",
      estimated_minutes: 60,
      priority: "high",
      category: "Deep Work",
      selected: true,
    },
  ])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const draft = loadOnboardingDraft()
    if (draft) {
      setRole(draft.role)
      setAboutText(draft.about_text)
      setGoalsText(draft.goals.join("\n"))
      setCategoriesText(draft.focus_categories.join(", "))
      setWorkDays(draft.work_days)
      setWorkStart(draft.work_start)
      setWorkEnd(draft.work_end)
      setDailyCapacityMinutes(draft.daily_capacity_minutes)
      setEnergyPeak(draft.energy_peak)
      setSessionMinutes(draft.session_minutes)
      setCoachingTone(draft.coaching_tone)
      setStarterTasks(
        draft.starter_tasks.map((t) => ({ ...t, selected: true })),
      )
      return
    }
    if (existingProfile) {
      if (existingProfile.role) setRole(existingProfile.role)
      if (existingProfile.about_text) setAboutText(existingProfile.about_text)
      if (existingProfile.goals.length)
        setGoalsText(existingProfile.goals.join("\n"))
      if (existingProfile.focus_categories.length)
        setCategoriesText(existingProfile.focus_categories.join(", "))
      setWorkDays(existingProfile.work_days)
      setWorkStart(existingProfile.work_start)
      setWorkEnd(existingProfile.work_end)
      setDailyCapacityMinutes(existingProfile.daily_capacity_minutes)
      setEnergyPeak(existingProfile.energy_peak)
      setSessionMinutes(existingProfile.session_minutes)
      setCoachingTone(existingProfile.coaching_tone)
    }
  }, [existingProfile])

  const handleReExtract = async () => {
    if (!aboutText.trim()) {
      toast.error("Write a short description first")
      return
    }
    try {
      const res = await extractMutation.mutateAsync({
        role,
        text: aboutText.trim(),
      })
      setRole(res.role)
      setGoalsText(res.goals.join("\n"))
      setCategoriesText(res.focus_categories.join(", "))
      setEnergyPeak(res.energy_peak)
      setDailyCapacityMinutes(res.daily_capacity_minutes)
      setSessionMinutes(res.session_minutes)
      setCoachingTone(res.coaching_tone)
      setStarterTasks(res.starter_tasks.map((t) => ({ ...t, selected: true })))
      toast.success(`Extracted via ${res.source}`)
    } catch {
      toast.error("Extraction failed")
    }
  }

  const toggleDay = (dayId: number) => {
    setWorkDays((prev) =>
      prev.includes(dayId)
        ? prev.filter((d) => d !== dayId)
        : [...prev, dayId].sort(),
    )
  }

  const handleFinish = async () => {
    setSaving(true)
    try {
      const goals = goalsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
      const focus_categories = categoriesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)

      await updateProfile.mutateAsync({
        role: role.trim() || "developer",
        about_text: aboutText.trim() || null,
        goals,
        focus_categories,
        work_days: workDays.length ? workDays : [0, 1, 2, 3, 4],
        work_start: workStart,
        work_end: workEnd,
        daily_capacity_minutes: dailyCapacityMinutes,
        energy_peak: energyPeak,
        session_minutes: sessionMinutes,
        coaching_tone: coachingTone,
        onboarding_completed: true,
      })

      const selectedTasks = starterTasks.filter(
        (t) => t.selected && t.title.trim(),
      )
      await Promise.all(
        selectedTasks.map((t) =>
          TasksService.createTask({
            body: {
              title: t.title.trim(),
              estimated_minutes: t.estimated_minutes,
              priority: t.priority,
              status: "todo",
            },
          }),
        ),
      )

      clearOnboardingDraft()
      toast.success("Workspace personalised!")
      navigate({ to: "/today" })
    } catch {
      toast.error("Could not complete onboarding")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-card/60 px-4 py-4 sm:px-8 flex items-center justify-between">
        <Logo />
        <span className="text-xs text-muted-foreground">
          Step {step + 1} of {STEPS.length}
        </span>
      </header>

      <main className="flex-1 mx-auto w-full max-w-2xl px-4 py-10 space-y-8">
        {/* Stepper */}
        <div className="flex items-center gap-2">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className={`flex-1 rounded-full py-1.5 px-3 text-xs font-medium border transition-colors ${
                idx === step
                  ? "bg-primary text-primary-foreground border-primary"
                  : idx < step
                    ? "bg-accent text-accent-foreground border-border"
                    : "bg-card text-muted-foreground border-border"
              }`}
            >
              {idx + 1}. {label}
            </button>
          ))}
        </div>

        <div className="rounded-[12px] border border-border bg-card p-6 sm:p-8 space-y-6">
          {step === 0 && (
            <div className="space-y-4">
              <div>
                <h1 className="font-serif text-3xl text-foreground">
                  Review your focus
                </h1>
                <p className="text-sm text-muted-foreground mt-1">
                  Confirm your role, goals, and focus categories.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-role">Role</Label>
                <Input
                  id="ob-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="rounded-[8px]"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="ob-about">About your current work</Label>
                  <div className="flex items-center gap-2">
                    <VoiceInputControl
                      compact
                      onTranscript={(val) => setAboutText(val)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleReExtract}
                      disabled={extractMutation.isPending}
                      className="h-7 text-xs gap-1"
                    >
                      <Sparkles className="size-3.5" />
                      Re-extract
                    </Button>
                  </div>
                </div>
                <Textarea
                  id="ob-about"
                  rows={3}
                  value={aboutText}
                  onChange={(e) => setAboutText(e.target.value)}
                  placeholder="Describe your projects, schedule, or study focus..."
                  className="rounded-[8px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-goals">Goals (one per line)</Label>
                <Textarea
                  id="ob-goals"
                  rows={3}
                  value={goalsText}
                  onChange={(e) => setGoalsText(e.target.value)}
                  className="rounded-[8px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-cats">
                  Focus categories (comma-separated)
                </Label>
                <Input
                  id="ob-cats"
                  value={categoriesText}
                  onChange={(e) => setCategoriesText(e.target.value)}
                  placeholder="Deep Coding, Code Review, Planning"
                  className="rounded-[8px]"
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-serif text-3xl text-foreground">
                  Set your daily rhythm
                </h1>
                <p className="text-sm text-muted-foreground mt-1">
                  The capacity planner uses this to schedule your day without
                  overload.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Work days</Label>
                <div className="flex flex-wrap gap-2">
                  {DAYS.map((d) => {
                    const active = workDays.includes(d.id)
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleDay(d.id)}
                        className={`px-3 py-1.5 rounded-[8px] text-xs font-medium border ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-muted-foreground border-border"
                        }`}
                      >
                        {d.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-start">Work start</Label>
                  <Input
                    id="ob-start"
                    type="time"
                    value={workStart}
                    onChange={(e) => setWorkStart(e.target.value)}
                    className="rounded-[8px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-end">Work end</Label>
                  <Input
                    id="ob-end"
                    type="time"
                    value={workEnd}
                    onChange={(e) => setWorkEnd(e.target.value)}
                    className="rounded-[8px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-cap">Daily capacity (minutes)</Label>
                  <Input
                    id="ob-cap"
                    type="number"
                    min={30}
                    max={720}
                    step={30}
                    value={dailyCapacityMinutes}
                    onChange={(e) =>
                      setDailyCapacityMinutes(Number(e.target.value) || 360)
                    }
                    className="rounded-[8px]"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-session">Focus block (minutes)</Label>
                  <Input
                    id="ob-session"
                    type="number"
                    min={15}
                    max={180}
                    step={15}
                    value={sessionMinutes}
                    onChange={(e) =>
                      setSessionMinutes(Number(e.target.value) || 45)
                    }
                    className="rounded-[8px]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label>When is your energy peak?</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(["morning", "afternoon", "evening"] as EnergyPeak[]).map(
                    (peak) => (
                      <button
                        key={peak}
                        type="button"
                        onClick={() => setEnergyPeak(peak)}
                        className={`py-2 px-3 rounded-[8px] text-xs font-medium capitalize border ${
                          energyPeak === peak
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border"
                        }`}
                      >
                        {peak}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-serif text-3xl text-foreground">
                  Choose your coaching tone
                </h1>
                <p className="text-sm text-muted-foreground mt-1">
                  How should Cadence write your daily briefings and suggestions?
                </p>
              </div>
              <div className="space-y-3">
                {(
                  [
                    {
                      id: "calm",
                      title: "Calm & grounded",
                      desc: "Measured, low-pressure guidance focused on steady progress.",
                    },
                    {
                      id: "direct",
                      title: "Direct & concise",
                      desc: "No fluff—clear priorities, trade-offs, and next actions.",
                    },
                    {
                      id: "encouraging",
                      title: "Encouraging & warm",
                      desc: "Supportive check-ins that celebrate momentum.",
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCoachingTone(t.id)}
                    className={`w-full text-left rounded-[10px] border p-4 transition-colors ${
                      coachingTone === t.id
                        ? "border-primary bg-accent/50"
                        : "border-border bg-background hover:bg-secondary/40"
                    }`}
                  >
                    <p className="font-medium text-sm text-foreground">
                      {t.title}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t.desc}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-serif text-3xl text-foreground">
                  Starter tasks
                </h1>
                <p className="text-sm text-muted-foreground mt-1">
                  Pick the tasks to add to your Today queue right away.
                </p>
              </div>
              <div className="space-y-2.5">
                {starterTasks.map((task, idx) => (
                  <div
                    key={`${task.title}-${idx}`}
                    className="flex items-center gap-3 rounded-[10px] border border-border bg-background p-3"
                  >
                    <Checkbox
                      checked={task.selected}
                      onCheckedChange={(checked) => {
                        setStarterTasks((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, selected: Boolean(checked) }
                              : item,
                          ),
                        )
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <Input
                        value={task.title}
                        onChange={(e) => {
                          const val = e.target.value
                          setStarterTasks((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, title: val } : item,
                            ),
                          )
                        }}
                        className="h-8 text-sm border-none shadow-none px-0 bg-transparent focus-visible:ring-0"
                      />
                    </div>
                    <Badge variant="secondary" className="text-[11px] shrink-0">
                      {task.estimated_minutes}m
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Footer nav */}
          <div className="flex items-center justify-between pt-4 border-t border-border">
            <Button
              type="button"
              variant="ghost"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="rounded-[8px] gap-1"
            >
              <ChevronLeft className="size-4" />
              Back
            </Button>

            {step < STEPS.length - 1 ? (
              <Button
                type="button"
                onClick={() =>
                  setStep((s) => Math.min(STEPS.length - 1, s + 1))
                }
                className="rounded-[8px] gap-1"
              >
                Next
                <ChevronRight className="size-4" />
              </Button>
            ) : (
              <Button
                type="button"
                disabled={saving}
                onClick={handleFinish}
                className="rounded-[8px] gap-1.5"
              >
                <Check className="size-4" />
                {saving ? "Saving..." : "Finish setup"}
              </Button>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
