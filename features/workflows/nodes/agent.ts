import type { Stagehand } from "@browserbasehq/stagehand"

import { isHttpUrl } from "@/features/workflows/lib/is-http-url"
import { buildStepPrompt } from "@/features/workflows/prompts/agent-step-prompt"
import { StepDecisionSchema } from "@/features/workflows/zod/agent-step-decision"

const MAX_STEPS = 10

export async function agent({
  stagehand,
  instruction,
}: {
  stagehand: Stagehand
  instruction: string
}) {
  const history: string[] = []

  for (let stepNumber = 1; stepNumber <= MAX_STEPS; stepNumber++) {
    const [page] = await stagehand.browser.context.pages()
    if (!page) {
      return {
        success: false,
        message: "No open browser page available.",
        completed: false,
      }
    }

    const url = await page.url()
    const title = await page.title()

    const { data: decision } = await stagehand.extract(
      buildStepPrompt({
        instruction,
        url,
        title,
        history,
        stepNumber,
        maxSteps: MAX_STEPS,
      }),
      StepDecisionSchema
    )
    const value = decision.value.trim()

    if (decision.action === "done") {
      return { success: true, message: value, completed: true }
    }

    if (decision.action === "fail") {
      return { success: false, message: value, completed: false }
    }

    if (decision.action === "goto") {
      if (!isHttpUrl(value)) {
        history.push(
          `Step ${stepNumber}: goto("${value}") -> failed: invalid http(s) URL`
        )
        continue
      }
      try {
        await page.goto(value, { waitUntil: "load", timeout: 30_000 })
        history.push(`Step ${stepNumber}: goto("${value}") -> ok`)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        history.push(
          `Step ${stepNumber}: goto("${value}") -> failed: ${message}`
        )
      }
      continue
    }

    try {
      const { data: result } = await stagehand.act(value)
      history.push(
        `Step ${stepNumber}: act("${value}") -> ${result.success ? "ok" : "failed"}: ${result.message}`
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      history.push(`Step ${stepNumber}: act("${value}") -> failed: ${message}`)
    }
  }

  return {
    success: false,
    message: `Stopped after ${MAX_STEPS} steps without completing the goal. Last step: ${history.at(-1) ?? "none"}`,
    completed: false,
  }
}
