import { mkdir } from "node:fs/promises"
import path from "node:path"

import { expect, test } from "@playwright/test"

import { randomEmail, randomPassword } from "./utils/random"

test.use({ storageState: { cookies: [], origins: [] } })

test("fresh account shows only real zero-state dashboard content", async ({
  page,
  request,
}) => {
  const fullName = "Mohit Raj"
  const email = randomEmail()
  const password = randomPassword()

  const signup = await request.post("/api/v1/users/signup", {
    data: { full_name: fullName, email, password },
  })
  expect(signup.ok()).toBeTruthy()

  await page.goto("/login")
  await page.getByTestId("email-input").fill(email)
  await page.getByTestId("password-input").fill(password)
  await page.getByRole("button", { name: "Log In" }).click()
  await page.waitForURL(/\/dashboard$/)

  await expect(
    page.getByRole("heading", {
      name: /Good (morning|afternoon|evening), Mohit/,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole("heading", { name: "Your day, already prepped." }),
  ).toBeVisible()
  await expect(
    page.getByRole("heading", { name: "Your day is open" }),
  ).toBeVisible()
  await expect(
    page.getByText("No tasks are queued yet. Add one to get started."),
  ).toBeVisible()
  await expect(page.getByRole("heading", { name: "Focus timer" })).toBeVisible()
  await expect(
    page.getByRole("heading", { name: "Monthly progress" }),
  ).toBeVisible()

  await expect(page.getByRole("main")).not.toContainText(
    /API Gateway Refactor|Finalize auth middleware refactor|84% complete/,
  )

  const screenshotsDirectory = path.resolve(
    process.cwd(),
    "../docs/screenshots",
  )
  await mkdir(screenshotsDirectory, { recursive: true })
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(
      page.getByRole("heading", { name: "Your day is open" }),
    ).toBeVisible()
    await page.screenshot({
      path: path.join(
        screenshotsDirectory,
        `fresh-user-zero-state-${width}.png`,
      ),
      fullPage: true,
    })
    const viewport = await page.evaluate(() => ({
      width: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
    }))
    expect(viewport.documentWidth).toBeLessThanOrEqual(viewport.width)
  }
})
