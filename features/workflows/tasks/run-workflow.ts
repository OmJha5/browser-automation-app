import toposort from "toposort"
import { logger, metadata, task } from "@trigger.dev/sdk"
import {
  browserbase,
  Stagehand,
  type StagehandBrowser,
} from "@browserbasehq/stagehand"

import { nodeExecutors } from "@/features/workflows/nodes/node-executors"
import {
  interpolate,
  type NodeOutputs,
} from "@/features/workflows/lib/interpolate"
import { getWorkflow } from "@/features/workflows/data"

// One entry per node the run will walk, published to the run's metadata under
// "steps" so the canvas can watch each node move through its lifecycle live.
export type RunStep = {
  nodeId: string
  status: "pending" | "running" | "done" | "failed"
}

// The Trigger.dev task the Run button fires. It loads the saved graph, works out
// what order the nodes should run in, and walks them.
export const runWorkflowTask = task({
  id: "run-workflow",
  run: async ({ workflowId, orgId }: { workflowId: string; orgId: string }) => {
    const workflow = await getWorkflow(orgId, workflowId)
    if (!workflow?.graph) throw new Error(`Workflow ${workflowId} has no graph`)

    const { nodes, edges } = workflow.graph
    const byId = new Map(nodes.map((n) => [n.id, n]))

    // Run only connected nodes — anything touching an edge. Orphans dropped on
    // the canvas are skipped. toposort orders them and throws on a cycle.
    // Nodes that have at least one wire
    const connected = new Set(edges.flatMap((e) => [e.source, e.target]))

    // Those connected nodes sorted from start to finish
    const order = toposort
      .array(
        nodes.map((n) => n.id),
        edges.map((e) => [e.source, e.target])
      )
      .filter((id) => connected.has(id))

    logger.log(`Running workflow ${workflow.name}`, { steps: order.length })

    // Seed every step as "pending" up front and publish, so the canvas can render
    // the full run as a list of spinners before any node starts. We mutate these
    // entries in place and re-publish on every status change below.
    const steps: RunStep[] = order.map((nodeId) => ({
      nodeId,
      status: "pending",
    }))
    metadata.set("steps", steps)

    // The run owns one Browserbase session, opened lazily on the first browser step
    // and reused by every later one, so the recording spans the whole flow. The
    // LLM routes through Browserbase's Model Gateway (BROWSERBASE_API_KEY), so no
    // separate provider key is needed.
    let browser: StagehandBrowser | undefined
    let stagehand: Stagehand | undefined
    const getStagehand = async () => {
      if (stagehand) return stagehand
      const apiKey = process.env.BROWSERBASE_API_KEY
      if (!apiKey) throw new Error("BROWSERBASE_API_KEY is not set")
      browser = await browserbase.launch({ apiKey })
      stagehand = await Stagehand.create({
        browser,
        apiKey,
        model: { modelName: "google/gemini-2.5-flash" },
      })
      return stagehand
    }

    // Each node's result, keyed by its id, so later nodes can pull from it.
    // Because we walk in dependency order, every id a node references is already
    // populated by the time we run it.
    const outputs: NodeOutputs = {}

    try {
      for (let i = 0; i < order.length; i++) {
        const id = order[i]
        const step = steps[i]
        const node = byId.get(id)!
        logger.log(`Running step: ${node.data.title}`)
        const executor = nodeExecutors[node.data.type]
        if (!executor) continue

        // Mark running before the executor and flush immediately: the "done" set
        // below happens before the SDK's next background flush, so without forcing
        // it here the "running" state is overwritten and the canvas never spins.
        step.status = "running"
        metadata.set("steps", steps)
        await metadata.flush()

        // Swap {{ nodeId.path }} placeholders for upstream output before running.
        const values = Object.fromEntries(
          Object.entries(node.data.values).map(([key, text]) => [
            key,
            interpolate({ text, outputs }),
          ])
        )
        try {
          outputs[id] = await executor({ values, getStagehand })
        } catch (error) {
          // Flush the "failed" state before the throw unwinds the run: a thrown run
          // returns no output, so this flushed metadata is the only way the canvas
          // ever learns which node failed.
          step.status = "failed"
          metadata.set("steps", steps)
          await metadata.flush()
          throw error
        }
        step.status = "done"
        metadata.set("steps", steps)
      }
    } finally {
      try {
        await stagehand?.close()
      } finally {
        await browser?.close()
      }
    }

    return { steps }
  },
})
