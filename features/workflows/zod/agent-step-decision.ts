import { z } from "zod/v4"

// Schema for one planner decision returned by Stagehand's extract() using
// Browserbase's Model Gateway — no extra LLM SDK or API key required.
export const StepDecisionSchema = z.object({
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

export type StepDecision = z.infer<typeof StepDecisionSchema>
