import { Mic, MicOff } from "lucide-react"

import { Button } from "@/components/ui/button"
import { type SpeechLanguage, useSpeechInput } from "@/hooks/useSpeechInput"

interface VoiceInputControlProps {
  onTranscript: (text: string) => void
  compact?: boolean
}

export function VoiceInputControl({
  onTranscript,
  compact = false,
}: VoiceInputControlProps) {
  const {
    isSupported,
    isListening,
    language,
    setLanguage,
    error,
    toggle,
    privacyNote,
  } = useSpeechInput({
    onTranscriptChange: onTranscript,
  })

  if (!isSupported) {
    return (
      <span className="text-[11px] text-muted-foreground">
        Voice unavailable in this browser
      </span>
    )
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Speech language"
          value={language}
          onChange={(e) => setLanguage(e.target.value as SpeechLanguage)}
          disabled={isListening}
          className="h-7 rounded-[6px] border border-border bg-background px-1.5 text-[11px] text-foreground"
        >
          <option value="en-IN">English (IN)</option>
          <option value="hi-IN">Hindi (IN)</option>
        </select>
        <Button
          type="button"
          variant={isListening ? "destructive" : "outline"}
          size="sm"
          onClick={toggle}
          className="h-7 rounded-[6px] px-2 text-xs gap-1"
          aria-label={isListening ? "Stop voice input" : "Start voice input"}
        >
          {isListening ? (
            <>
              <MicOff className="size-3.5" />
              {!compact && <span>Stop</span>}
            </>
          ) : (
            <>
              <Mic className="size-3.5" />
              {!compact && <span>Speak</span>}
            </>
          )}
        </Button>
      </div>
      {error && <p className="text-[11px] text-destructive">{error}</p>}
      {!compact && !error && (
        <p className="text-[10px] text-muted-foreground text-right max-w-[260px]">
          {privacyNote}
        </p>
      )}
    </div>
  )
}
