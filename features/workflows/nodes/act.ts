import type { Stagehand } from "@browserbasehq/stagehand"

export async function act({
  stagehand,
  instruction,
}: {
  stagehand: Stagehand
  instruction: string
}) {
  const { data: result } = await stagehand.act(instruction)
  const [page] = await stagehand.browser.context.pages()
  return {
    success: result.success,
    message: result.message,
    url: await page.url(),
  }
}
