import { Link } from "@tanstack/react-router"
import { ArrowRight, Sparkles, Wand2 } from "lucide-react"
import { useState } from "react"

import { VoiceInputControl } from "@/components/Common/VoiceInputControl"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  type ProfileExtractResult,
  saveOnboardingDraft,
  useExtractProfilePreview,
} from "@/hooks/useProfile"

const ROLE_OPTIONS = [
  { id: "student", label: "Student" },
  { id: "developer", label: "Developer" },
  { id: "founder", label: "Founder" },
  { id: "designer", label: "Designer" },
  { id: "pm", label: "PM" },
  { id: "other", label: "Other" },
]

interface GetFamiliarModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPreviewReady?: (result: ProfileExtractResult) => void
  onNameChange?: (name: string) => void
  voiceSlot?: React.ReactNode
  descriptionValue?: string
  onDescriptionChange?: (val: string) => void
}

export function GetFamiliarModal({
  open,
  onOpenChange,
  onPreviewReady,
  onNameChange,
  voiceSlot,
  descriptionValue,
  onDescriptionChange,
}: GetFamiliarModalProps) {
  const [name, setName] = useState("")
  const [role, setRole] = useState("developer")
  const [internalText, setInternalText] = useState("")
  const [preview, setPreview] = useState<ProfileExtractResult | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const text = descriptionValue !== undefined ? descriptionValue : internalText
  const setText = (val: string) => {
    if (onDescriptionChange) {
      onDescriptionChange(val)
    } else {
      setInternalText(val)
    }
  }

  const extractMutation = useExtractProfilePreview(true)

  const handleNameInput = (val: string) => {
    setName(val)
    onNameChange?.(val)
  }

  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    if (!text.trim()) {
      setErrorMsg("Tell Cadence one line about what you're working on.")
      return
    }
    try {
      const result = await extractMutation.mutateAsync({
        name: name.trim() || undefined,
        role,
        text: text.trim(),
      })
      setPreview(result)
      saveOnboardingDraft(result)
      onPreviewReady?.(result)
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not generate preview",
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px] bg-card border-border rounded-[12px]">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl text-foreground">
            Get familiar with Cadence
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Share a quick intro so Cadence can tailor your focus categories,
            daily rhythm, and starter tasks. Nothing is saved until you sign up.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleExtract} className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <Label htmlFor="gf-name">Your first name</Label>
            <Input
              id="gf-name"
              placeholder="e.g. Aarav"
              value={name}
              onChange={(e) => handleNameInput(e.target.value)}
              className="rounded-[8px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label>What best describes your work?</Label>
            <div className="flex flex-wrap gap-2">
              {ROLE_OPTIONS.map((opt) => {
                const active = role === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRole(opt.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-secondary/60 text-foreground border-border hover:bg-secondary"
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="gf-about">
                One line on what you are focusing on right now
              </Label>
              {voiceSlot ?? (
                <VoiceInputControl
                  compact
                  onTranscript={(val) => setText(val)}
                />
              )}
            </div>
            <Textarea
              id="gf-about"
              rows={2}
              placeholder="e.g. Shipping a SaaS MVP, 6 hours a day, best focus in the morning."
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="rounded-[8px] resize-none"
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-destructive font-medium">{errorMsg}</p>
          )}

          <Button
            type="submit"
            disabled={extractMutation.isPending}
            className="w-full rounded-[8px] gap-2"
          >
            <Wand2 className="size-4" />
            {extractMutation.isPending
              ? "Tailoring your workspace..."
              : "Preview my setup"}
          </Button>
        </form>

        {preview && (
          <div className="mt-4 rounded-[10px] border border-border bg-background p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <Sparkles className="size-4 text-primary" />
                <span>Ready for {preview.name ? preview.name : "you"}</span>
              </div>
              <Badge variant="secondary" className="text-[11px] uppercase">
                {preview.source}
              </Badge>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {preview.focus_categories.map((cat) => (
                <span
                  key={cat}
                  className="px-2.5 py-0.5 rounded-full text-xs bg-accent text-accent-foreground font-medium"
                >
                  {cat}
                </span>
              ))}
            </div>

            <div className="text-xs text-muted-foreground">
              {Math.round(preview.daily_capacity_minutes / 60)}h daily capacity
              · {preview.energy_peak} peak · {preview.session_minutes}m focus
              blocks
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Button asChild className="flex-1 rounded-[8px] gap-1.5">
                <Link to="/dashboard">
                  Continue to Sign up
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="rounded-[8px]">
                <Link to="/dashboard">Dashboard</Link>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
