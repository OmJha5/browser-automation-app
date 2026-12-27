import type { Stagehand } from "@browserbasehq/stagehand"
import { z } from "zod/v4"

const MAX_STEPS = 10

// Schema for one planner decision returned by Stagehand's extract() using
// Browserbase's Model Gateway — no extra LLM SDK or API key required.
const StepDecisionSchema = z.object({
  action: z.enum(["act", "goto", "done", "fail"]),
  value: z
    .string()
    .describe(
      'For "act": one atomic browser instruction (e.g. "Type NVDA into the search input" or "Click the search button"). ' +
        'For "goto": a full http:// or https:// URL to navigate to. ' +
        'For "done": the concise final answer or summary of what was accomplished. ' +
        'For "fail": a concise reason why the goal could not be completed.'
    ),
})

function isHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw)
    return parsed.protocol === "https:" || parsed.protocol === "http:"
  } catch {
    return false
  }
}

function buildStepPrompt({
  instruction,
  url,
  title,
  history,
  stepNumber,
}: {
  instruction: string
  url: string
  title: string
  history: string[]
  stepNumber: number
}): string {
  const historyBlock =
    history.length > 0 ? history.join("\n") : "No steps taken yet."

  return [
    "You are controlling a web browser one atomic step at a time to accomplish the user's goal.",
    `Goal: ${instruction}`,
    `Current page URL: ${url}`,
    `Current page title: ${title}`,
    `Step ${stepNumber} of ${MAX_STEPS}.`,
    "Steps taken so far:",
    historyBlock,
    "",
    "Inspect the current page and decide the single best next action:",
    '- Choose "done" if the goal is already satisfied on the current page, and put the final answer or summary in "value".',
    '- Choose "goto" only if you need to navigate directly to a full http(s) URL (put only the URL in "value").',
    '- Choose "act" to perform ONE atomic interaction on the current page (do not combine multiple steps like "type and press enter").',
    '- Choose "fail" if the goal cannot be completed (e.g. blocked, missing login, or repeated failures) and explain why in "value".',
    "Do not repeat a step that already failed without changing your approach.",
  ].join("\n")
}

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
      buildStepPrompt({ instruction, url, title, history, stepNumber }),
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
