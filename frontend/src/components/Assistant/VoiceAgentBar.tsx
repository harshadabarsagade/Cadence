import { Mic, MicOff, Send, Sparkles, Volume2, VolumeX } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useVoiceCommand } from "@/hooks/useAssistant"
import { type SpeechLanguage, useSpeechInput } from "@/hooks/useSpeechInput"
import { cn } from "@/lib/utils"

export function VoiceAgentBar() {
  const [lang, setLang] = useState<SpeechLanguage>("en-IN")
  const [transcript, setTranscript] = useState("")
  const [replyText, setReplyText] = useState<string | null>(null)
  const [muted, setMuted] = useState(false)

  const voiceCommand = useVoiceCommand()

  const speakReply = useCallback(
    (text: string, targetLang: SpeechLanguage) => {
      if (
        muted ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        return
      }
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = targetLang
      utterance.rate = 1.0
      window.speechSynthesis.speak(utterance)
    },
    [muted],
  )

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  const submitCommand = useCallback(
    async (text: string) => {
      const trimmed = text.trim()
      if (!trimmed || voiceCommand.isPending) return
      const res = await voiceCommand.mutateAsync({
        transcript: trimmed,
        lang,
      })
      setReplyText(res.reply_text)
      speakReply(res.reply_text, lang)
    },
    [lang, speakReply, voiceCommand],
  )

  const {
    isSupported: speechSupported,
    isListening,
    start: startListening,
    stop: stopListening,
    setLanguage,
  } = useSpeechInput({
    initialLanguage: lang,
    onTranscriptChange: (spoken: string) => {
      setTranscript(spoken)
    },
  })

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev
      if (
        next &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        window.speechSynthesis.cancel()
      }
      return next
    })
  }

  return (
    <section
      aria-label="Cadence Live Voice Agent"
      className="rounded-[12px] border border-border bg-card p-3 shadow-xs space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-foreground">
          <Sparkles className="size-3.5 text-primary" strokeWidth={1.75} />
          <span>Cadence Live Voice Agent</span>
          {isListening && (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] text-destructive">
              Listening…
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-[8px] border border-border bg-muted/40 p-0.5 text-[11px]">
            {(["en-IN", "hi-IN"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setLang(option)
                  setLanguage(option)
                }}
                className={cn(
                  "rounded-[6px] px-2 py-0.5 font-medium transition-colors",
                  lang === option
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option === "en-IN" ? "EN" : "HI"}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleToggleMute}
            aria-label={muted ? "Unmute voice replies" : "Mute voice replies"}
            title={muted ? "Unmute voice replies" : "Mute / Stop speaking"}
          >
            {muted ? (
              <VolumeX
                className="size-4 text-muted-foreground"
                strokeWidth={1.5}
              />
            ) : (
              <Volume2 className="size-4 text-foreground" strokeWidth={1.5} />
            )}
          </Button>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submitCommand(transcript)
        }}
        className="flex items-center gap-2"
      >
        {speechSupported && (
          <Button
            type="button"
            variant={isListening ? "destructive" : "outline"}
            size="icon-sm"
            onClick={() => (isListening ? stopListening() : startListening())}
            aria-label={isListening ? "Stop voice agent" : "Start voice agent"}
            className="shrink-0 rounded-[8px]"
          >
            {isListening ? (
              <MicOff className="size-4" strokeWidth={1.5} />
            ) : (
              <Mic className="size-4" strokeWidth={1.5} />
            )}
          </Button>
        )}
        <Input
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder={
            lang === "hi-IN"
              ? 'बोलें या लिखें (जैसे "नया टास्क जोड़ें: रिपोर्ट भेजना")'
              : 'Speak or type a command (e.g. "Add Q3 review 30m high" or "Complete roadmap")'
          }
          className="h-8 bg-background text-sm"
        />
        <Button
          type="submit"
          size="sm"
          disabled={!transcript.trim() || voiceCommand.isPending}
          className="h-8 rounded-[8px] shrink-0"
        >
          <Send className="size-3.5" strokeWidth={1.5} />
          <span>{voiceCommand.isPending ? "Running…" : "Send"}</span>
        </Button>
      </form>

      {replyText && (
        <div className="rounded-[8px] bg-muted/50 px-3 py-2 text-xs text-foreground">
          <span className="font-medium text-primary">Cadence: </span>
          <span>{replyText}</span>
        </div>
      )}
    </section>
  )
}
