import { useQueryClient } from "@tanstack/react-query"
import { useRef } from "react"
import { toast } from "sonner"

import { client } from "@/client/client.gen"
import { Button } from "@/components/ui/button"

export default function GuestData() {
  const fileInput = useRef<HTMLInputElement>(null)
  const queryClient = useQueryClient()

  const exportData = async () => {
    try {
      const response = await client.get<Record<string, unknown>, unknown, true>(
        {
          url: "/api/v1/profile/export",
        },
      )
      const file = new Blob([JSON.stringify(response.data, null, 2)], {
        type: "application/json",
      })
      const url = URL.createObjectURL(file)
      const link = document.createElement("a")
      link.href = url
      link.download = `cadence-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      toast.success("Backup downloaded")
    } catch {
      toast.error("Could not export your data")
    }
  }

  const importData = async (file: File) => {
    try {
      const backup: unknown = JSON.parse(await file.text())
      await client.post<{ mode: "merge" }, unknown, true>({
        url: "/api/v1/backup/import",
        body: { backup, mode: "merge" },
        headers: { "Content-Type": "application/json" },
      })
      await queryClient.invalidateQueries()
      toast.success("Backup merged into your workspace")
    } catch {
      toast.error("Could not import that backup")
    } finally {
      if (fileInput.current) fileInput.current.value = ""
    }
  }

  const resetData = async () => {
    if (
      !window.confirm(
        "Reset all tasks, projects, focus sessions, summaries, and profile data? This cannot be undone. Export a backup first if you may need it.",
      )
    ) {
      return
    }
    try {
      await client.post<{ message: string }, unknown, true>({
        url: "/api/v1/backup/reset",
        body: { confirm: true },
        headers: { "Content-Type": "application/json" },
      })
      await queryClient.invalidateQueries()
      toast.success("Your data has been reset")
    } catch {
      toast.error("Could not reset your data")
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-semibold text-foreground">Guest data</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Keep a backup to preserve access to your guest workspace if browser
          data is cleared.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => void exportData()}
        >
          Export my data
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => fileInput.current?.click()}
        >
          Import backup
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Choose a Cadence backup file"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void importData(file)
          }}
        />
      </div>
      <div className="border-t border-border pt-5">
        <Button
          type="button"
          variant="destructive"
          onClick={() => void resetData()}
        >
          Reset my data
        </Button>
      </div>
    </div>
  )
}
