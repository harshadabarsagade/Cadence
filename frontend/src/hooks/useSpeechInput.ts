import { useCallback, useEffect, useRef, useState } from "react"

export type SpeechLanguage = "en-IN" | "hi-IN"

interface SpeechRecognitionAlternative {
  transcript: string
}

interface SpeechRecognitionResult {
  isFinal: boolean
  0: SpeechRecognitionAlternative
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResult>
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export interface UseSpeechInputOptions {
  initialLanguage?: SpeechLanguage
  onTranscriptChange?: (transcript: string) => void
}

export function useSpeechInput(options: UseSpeechInputOptions = {}) {
  const { initialLanguage = "en-IN", onTranscriptChange } = options
  const [language, setLanguage] = useState<SpeechLanguage>(initialLanguage)
  const [isListening, setIsListening] = useState(false)
  const [transcript, setTranscript] = useState("")
  const [error, setError] = useState<string | null>(null)
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null)
  const onTranscriptRef = useRef(onTranscriptChange)
  onTranscriptRef.current = onTranscriptChange

  const isSupported = getSpeechRecognitionCtor() !== null

  const stop = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // ignore if already stopped
      }
      recognitionRef.current = null
    }
    setIsListening(false)
  }, [])

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      setError(
        "Voice input is not supported in this browser. Please type instead.",
      )
      return
    }
    setError(null)
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort()
      } catch {
        // ignore
      }
    }

    const recognition = new Ctor()
    recognition.lang = language
    recognition.continuous = true
    recognition.interimResults = true

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let combined = ""
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i]
        if (res?.[0]?.transcript) {
          combined += res[0].transcript
        }
      }
      const cleaned = combined.trim()
      setTranscript(cleaned)
      onTranscriptRef.current?.(cleaned)
    }

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (
        event.error === "not-allowed" ||
        event.error === "service-not-allowed"
      ) {
        setError(
          "Microphone permission denied. You can type your input instead.",
        )
      } else if (event.error !== "aborted") {
        setError(
          `Voice capture paused (${event.error}). You can edit or type instead.`,
        )
      }
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
      setIsListening(true)
    } catch {
      setError("Could not start microphone. Please type instead.")
      setIsListening(false)
    }
  }, [language])

  const toggle = useCallback(() => {
    if (isListening) {
      stop()
    } else {
      start()
    }
  }, [isListening, start, stop])

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort()
        } catch {
          // ignore
        }
      }
    }
  }, [])

  return {
    isSupported,
    isListening,
    language,
    setLanguage,
    transcript,
    setTranscript,
    error,
    start,
    stop,
    toggle,
    privacyNote:
      "Voice is processed by your browser's speech engine; only the text you submit is sent to Cadence.",
  }
}
