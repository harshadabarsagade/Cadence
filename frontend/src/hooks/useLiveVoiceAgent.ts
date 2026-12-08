import { useCallback, useEffect, useRef, useState } from "react"

export type LiveVoiceState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "error"

type LiveVoiceOptions = {
  onPartialTranscript: (text: string) => void
  onFinalTranscript: (text: string) => void
  onReply: (text: string) => void
  onError: (message: string) => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function resampleToPcm16(input: Float32Array, inputRate: number): ArrayBuffer {
  const outputLength = Math.floor((input.length * 16000) / inputRate)
  const output = new Int16Array(outputLength)
  const step = inputRate / 16000
  for (let index = 0; index < outputLength; index += 1) {
    const position = index * step
    const leftIndex = Math.floor(position)
    const rightIndex = Math.min(leftIndex + 1, input.length - 1)
    const fraction = position - leftIndex
    const sample =
      input[leftIndex] * (1 - fraction) + input[rightIndex] * fraction
    const bounded = Math.max(-1, Math.min(1, sample))
    output[index] = bounded < 0 ? bounded * 32768 : bounded * 32767
  }
  return output.buffer
}

export function useLiveVoiceAgent(options: LiveVoiceOptions) {
  const [state, setState] = useState<LiveVoiceState>("idle")
  const [isMicActive, setIsMicActive] = useState(false)
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const stateRef = useRef<LiveVoiceState>("idle")
  const optionsRef = useRef(options)
  const socketRef = useRef<WebSocket | null>(null)
  const socketPromiseRef = useRef<Promise<WebSocket> | null>(null)
  const stateWaiterRef = useRef<{
    resolve: () => void
    reject: (error: Error) => void
  } | null>(null)
  const microphoneStreamRef = useRef<MediaStream | null>(null)
  const microphoneContextRef = useRef<AudioContext | null>(null)
  const microphoneSourceRef = useRef<MediaStreamAudioSourceNode | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const playbackContextRef = useRef<AudioContext | null>(null)
  const playbackSourcesRef = useRef(new Set<AudioBufferSourceNode>())
  const nextPlaybackTimeRef = useRef(0)

  useEffect(() => {
    optionsRef.current = options
  }, [options])

  const updateState = useCallback((nextState: LiveVoiceState) => {
    stateRef.current = nextState
    setState(nextState)
    const waiter = stateWaiterRef.current
    if (waiter && nextState === "listening") {
      stateWaiterRef.current = null
      waiter.resolve()
    } else if (waiter && nextState === "error") {
      stateWaiterRef.current = null
      waiter.reject(new Error("Sarvam live voice could not start."))
    }
  }, [])

  const stopPlayback = useCallback(() => {
    playbackSourcesRef.current.forEach((source) => {
      source.stop()
      source.disconnect()
    })
    playbackSourcesRef.current.clear()
    nextPlaybackTimeRef.current = 0
  }, [])

  const playAudioChunk = useCallback(
    (encodedAudio: string, sampleRate: number) => {
      const binary = atob(encodedAudio)
      const sampleCount = Math.floor(binary.length / 2)
      if (sampleCount === 0) return
      const context =
        playbackContextRef.current ??
        new AudioContext({ sampleRate: 16000 })
      playbackContextRef.current = context
      const audioBuffer = context.createBuffer(1, sampleCount, sampleRate)
      const samples = audioBuffer.getChannelData(0)
      for (let index = 0; index < sampleCount; index += 1) {
        const lowByte = binary.charCodeAt(index * 2)
        const highByte = binary.charCodeAt(index * 2 + 1)
        const unsignedSample = lowByte | (highByte << 8)
        const signedSample =
          unsignedSample > 32767 ? unsignedSample - 65536 : unsignedSample
        samples[index] = signedSample / 32768
      }

      const source = context.createBufferSource()
      source.buffer = audioBuffer
      source.connect(context.destination)
      source.onended = () => {
        playbackSourcesRef.current.delete(source)
        source.disconnect()
      }
      const startAt = Math.max(context.currentTime, nextPlaybackTimeRef.current)
      source.start(startAt)
      nextPlaybackTimeRef.current = startAt + audioBuffer.duration
      playbackSourcesRef.current.add(source)
    },
    [],
  )

  const ensureSocket = useCallback((): Promise<WebSocket> => {
    const currentSocket = socketRef.current
    if (currentSocket?.readyState === WebSocket.OPEN) {
      return Promise.resolve(currentSocket)
    }
    if (socketPromiseRef.current) return socketPromiseRef.current

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
    const socket = new WebSocket(
      `${protocol}//${window.location.host}/api/v1/ai/voice-agent/ws`,
    )
    socketRef.current = socket

    const connection = new Promise<WebSocket>((resolve, reject) => {
      socket.onopen = () => resolve(socket)
      socket.onerror = () => {
        updateState("error")
        optionsRef.current.onError(
          "Could not connect to live voice. You can still type your request.",
        )
        reject(new Error("Live voice connection failed."))
      }
      socket.onclose = () => {
        socketRef.current = null
        socketPromiseRef.current = null
        if (stateRef.current !== "error") updateState("idle")
      }
      socket.onmessage = (event: MessageEvent<unknown>) => {
        if (typeof event.data !== "string") return
        let parsed: unknown
        try {
          parsed = JSON.parse(event.data)
        } catch {
          updateState("error")
          optionsRef.current.onError("Live voice returned an invalid response.")
          return
        }
        if (!isRecord(parsed) || typeof parsed.type !== "string") return

        if (parsed.type === "state") {
          const nextState = parsed.state
          if (
            nextState === "idle" ||
            nextState === "listening" ||
            nextState === "thinking" ||
            nextState === "speaking" ||
            nextState === "error"
          ) {
            updateState(nextState)
          }
        } else if (parsed.type === "transcript.partial") {
          if (typeof parsed.text === "string") {
            optionsRef.current.onPartialTranscript(parsed.text)
          }
        } else if (parsed.type === "transcript.final") {
          if (typeof parsed.text === "string") {
            optionsRef.current.onFinalTranscript(parsed.text)
            optionsRef.current.onPartialTranscript("")
          }
        } else if (parsed.type === "command.result") {
          if (
            isRecord(parsed.data) &&
            typeof parsed.data.reply_text === "string"
          ) {
            optionsRef.current.onReply(parsed.data.reply_text)
          }
        } else if (parsed.type === "audio.chunk") {
          if (
            typeof parsed.audio === "string" &&
            parsed.codec === "linear16" &&
            typeof parsed.sample_rate === "number"
          ) {
            playAudioChunk(parsed.audio, parsed.sample_rate)
          }
        } else if (parsed.type === "audio.stop") {
          stopPlayback()
        } else if (parsed.type === "latency") {
          if (typeof parsed.eos_to_first_audio_ms === "number") {
            setLatencyMs(parsed.eos_to_first_audio_ms)
          }
        } else if (parsed.type === "error") {
          const message =
            typeof parsed.message === "string"
              ? parsed.message
              : "Live voice encountered an error."
          optionsRef.current.onError(message)
          updateState("error")
          const waiter = stateWaiterRef.current
          if (waiter) {
            stateWaiterRef.current = null
            waiter.reject(new Error(message))
          }
        }
      }
    })
    socketPromiseRef.current = connection
    return connection
  }, [playAudioChunk, stopPlayback, updateState])

  const cleanupMicrophone = useCallback(() => {
    processorRef.current?.disconnect()
    processorRef.current = null
    microphoneSourceRef.current?.disconnect()
    microphoneSourceRef.current = null
    microphoneStreamRef.current?.getTracks().forEach((track) => track.stop())
    microphoneStreamRef.current = null
    const context = microphoneContextRef.current
    microphoneContextRef.current = null
    if (context && context.state !== "closed") void context.close()
    setIsMicActive(false)
  }, [])

  const waitForListening = useCallback(
    () =>
      new Promise<void>((resolve, reject) => {
        if (stateRef.current === "listening") {
          resolve()
          return
        }
        stateWaiterRef.current = { resolve, reject }
      }),
    [],
  )

  const start = useCallback(async () => {
    if (isMicActive) return
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === "undefined"
    ) {
      updateState("error")
      optionsRef.current.onError(
        "Microphone access is unavailable. Type your request instead.",
      )
      return
    }
    try {
      const socket = await ensureSocket()
      const listening = waitForListening()
      socket.send(JSON.stringify({ type: "start" }))
      await listening

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      const context = new AudioContext({ sampleRate: 16000 })
      await context.resume()
      const source = context.createMediaStreamSource(stream)
      const processor = context.createScriptProcessor(2048, 1, 1)
      processor.onaudioprocess = (event) => {
        if (socket.readyState !== WebSocket.OPEN) return
        const pcm = resampleToPcm16(
          event.inputBuffer.getChannelData(0),
          context.sampleRate,
        )
        socket.send(pcm)
      }
      source.connect(processor)
      processor.connect(context.destination)
      microphoneStreamRef.current = stream
      microphoneContextRef.current = context
      microphoneSourceRef.current = source
      processorRef.current = processor
      setIsMicActive(true)
      setLatencyMs(null)
    } catch (error) {
      cleanupMicrophone()
      updateState("error")
      optionsRef.current.onError(
        error instanceof Error
          ? error.message
          : "Microphone could not start. Type your request instead.",
      )
      const socket = socketRef.current
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "stop" }))
      }
    }
  }, [
    cleanupMicrophone,
    ensureSocket,
    isMicActive,
    updateState,
    waitForListening,
  ])

  const stop = useCallback(() => {
    cleanupMicrophone()
    const socket = socketRef.current
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "stop" }))
    }
    updateState("idle")
  }, [cleanupMicrophone, updateState])

  const interrupt = useCallback(() => {
    stopPlayback()
    const socket = socketRef.current
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "interrupt" }))
    }
  }, [stopPlayback])

  useEffect(
    () => () => {
      cleanupMicrophone()
      stopPlayback()
      socketRef.current?.close()
      const context = playbackContextRef.current
      playbackContextRef.current = null
      if (context && context.state !== "closed") void context.close()
    },
    [cleanupMicrophone, stopPlayback],
  )

  return {
    state,
    isMicActive,
    latencyMs,
    start,
    stop,
    interrupt,
  }
}
