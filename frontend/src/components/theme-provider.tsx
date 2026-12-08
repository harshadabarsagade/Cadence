import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react"

import {
  safeStorageGet,
  safeStorageSet,
  THEME_STORAGE_KEY,
} from "@/lib/customization"

export type Theme = "blue" | "ice" | "slate"

const VALID_THEMES = new Set<Theme>(["blue", "ice", "slate"])

function normalizeTheme(value: unknown, fallback: Theme): Theme {
  if (typeof value === "string" && VALID_THEMES.has(value as Theme)) {
    return value as Theme
  }
  return fallback
}

type ThemeProviderProps = {
  children: React.ReactNode
  defaultTheme?: Theme
  storageKey?: string
}

type ThemeProviderState = {
  theme: Theme
  resolvedTheme: "light"
  setTheme: (theme: Theme) => void
}

const initialState: ThemeProviderState = {
  theme: "blue",
  resolvedTheme: "light",
  setTheme: () => null,
}

const ThemeProviderContext = createContext<ThemeProviderState>(initialState)

export function ThemeProvider({
  children,
  defaultTheme = "blue",
  storageKey = THEME_STORAGE_KEY,
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(() =>
    normalizeTheme(safeStorageGet(storageKey), defaultTheme),
  )

  useEffect(() => {
    const root = window.document.documentElement
    root.classList.remove("dark")
    root.classList.add("light")
    root.setAttribute("data-theme", theme)
  }, [theme])

  useEffect(() => {
    const syncFromStorage = () => {
      setThemeState(normalizeTheme(safeStorageGet(storageKey), defaultTheme))
    }
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === storageKey) {
        syncFromStorage()
      }
    }
    const handleCustom = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail
      if (detail?.key === "*" || detail?.key === storageKey) {
        syncFromStorage()
      }
    }
    window.addEventListener("storage", handleStorage)
    window.addEventListener("cadence:customization-updated", handleCustom)
    return () => {
      window.removeEventListener("storage", handleStorage)
      window.removeEventListener("cadence:customization-updated", handleCustom)
    }
  }, [defaultTheme, storageKey])

  const setTheme = useCallback(
    (nextTheme: Theme) => {
      const normalized = normalizeTheme(nextTheme, defaultTheme)
      safeStorageSet(storageKey, normalized)
      setThemeState(normalized)
    },
    [defaultTheme, storageKey],
  )

  const value: ThemeProviderState = {
    theme,
    resolvedTheme: "light",
    setTheme,
  }

  return (
    <ThemeProviderContext.Provider value={value}>
      {children}
    </ThemeProviderContext.Provider>
  )
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext)

  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider")
  }

  return context
}
