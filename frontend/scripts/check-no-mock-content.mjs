import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const sourceDirectory = path.resolve(scriptDirectory, "../src")
const bannedContent = [
  "Good morning, Priya",
  "API Gateway Refactor",
  "Session 2 of 4",
  "5-day streak",
  "84% complete",
  "3 of 4",
  "12 days",
  "38.5 hrs",
  "Move my 3 PM prep",
  "Developer Workspace",
]

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name)
      return entry.isDirectory() ? sourceFiles(entryPath) : [entryPath]
    }),
  )
  return files.flat()
}

const violations = []
for (const file of await sourceFiles(sourceDirectory)) {
  const content = await readFile(file, "utf8")
  for (const phrase of bannedContent) {
    if (content.includes(phrase)) {
      violations.push(`${path.relative(sourceDirectory, file)}: ${phrase}`)
    }
  }
}

if (violations.length > 0) {
  console.error("Mock content found in frontend/src:")
  for (const violation of violations) console.error(`- ${violation}`)
  process.exitCode = 1
} else {
  console.log(
    "Mock-content check passed: no banned sample strings in frontend/src.",
  )
}
