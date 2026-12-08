import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import { createRouter, RouterProvider } from "@tanstack/react-router"
import { AxiosError } from "axios"
import { StrictMode } from "react"
import ReactDOM from "react-dom/client"
import { client } from "./client/client.gen"
import { ThemeProvider } from "./components/theme-provider"
import { Toaster } from "./components/ui/sonner"
import "./index.css"
import { routeTree } from "./routeTree.gen"

client.setConfig({
  baseURL: import.meta.env.DEV ? (import.meta.env.VITE_API_URL ?? "http://localhost:8000") : "",
  withCredentials: true,
})

const handleApiError = (error: Error) => {
  if (
    error instanceof AxiosError &&
    [401, 403].includes(error.response?.status ?? 0)
  ) {
    localStorage.removeItem("cadence_guest_session")
    window.location.href = "/"
  }
}
const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: handleApiError,
  }),
  mutationCache: new MutationCache({
    onError: handleApiError,
  }),
})

const router = createRouter({ routeTree })
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router
  }
}

const root = ReactDOM.createRoot(document.getElementById("root")!)

const renderApp = () => {
  root.render(
    <StrictMode>
      <ThemeProvider defaultTheme="blue" storageKey="cadence-theme">
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
          <Toaster richColors closeButton />
        </QueryClientProvider>
      </ThemeProvider>
    </StrictMode>,
  )
}

const startGuestWorkspace = async () => {
  await client.post({ url: "/api/v1/guest/session" })
  localStorage.setItem("cadence_guest_session", "1")
  renderApp()
}

void startGuestWorkspace().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : "Unexpected startup error"
  root.render(
    <main role="alert" className="p-8 font-sans text-red-700">
      Could not start your workspace: {message}
    </main>,
  )
})
