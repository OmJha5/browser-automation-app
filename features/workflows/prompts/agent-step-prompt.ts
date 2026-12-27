export function buildStepPrompt({
  instruction,
  url,
  title,
  history,
  stepNumber,
  maxSteps,
}: {
  instruction: string
  url: string
  title: string
  history: string[]
  stepNumber: number
  maxSteps: number
}): string {
  const historyBlock =
    history.length > 0 ? history.join("\n") : "No steps taken yet."

  return [
    "You are controlling a web browser one atomic step at a time to accomplish the user's goal.",
    `Goal: ${instruction}`,
    `Current page URL: ${url}`,
    `Current page title: ${title}`,
    `Step ${stepNumber} of ${maxSteps}.`,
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
