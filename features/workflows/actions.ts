"use server"

import { auth } from "@clerk/nextjs/server"
import { runs, tasks } from "@trigger.dev/sdk"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import type { runWorkflowTask } from "@/features/workflows/tasks/run-workflow"
import { validateGraph } from "@/features/workflows/lib/validate-graph"
import { nodeRegistry } from "@/features/workflows/nodes/node-registry"
import { liveblocks } from "@/lib/liveblocks"
import {
  createWorkflow,
  deleteWorkflow,
  saveWorkflowGraph,
} from "@/features/workflows/data"
import type { WorkflowGraph } from "@/lib/db/schema"

export async function createWorkflowAction(name: string) {
  const { userId, orgId } = await auth()

  if (!userId || !orgId) {
    throw new Error("No active organization")
  }

  const workflow = await createWorkflow(orgId, name)

  revalidatePath("/", "layout")
  redirect(`/workflows/${workflow.id}`)
}

export async function deleteWorkflowAction(id: string) {
  const { userId, orgId } = await auth()

  if (!userId || !orgId) {
    throw new Error("No active organization")
  }

  const workflow = await deleteWorkflow(orgId, id)
  if (!workflow) {
    throw new Error("Workflow not found")
  }

  // The workflow id doubles as its Liveblocks room id — clean it up too.
  await liveblocks.deleteRoom(id)

  revalidatePath("/", "layout")
  redirect("/")
}

export async function runWorkflowAction({
  id,
  graph,
}: {
  id: string
  graph: WorkflowGraph
}) {
  const { userId, orgId, has } = await auth()

  if (!userId || !orgId) {
    throw new Error("No active organization")
  }

  // Premium nodes are Pro-only. Enforce it here rather than in the run task: the
  // action holds the Clerk session (and has()), while the Trigger.dev task runs
  // with no auth context. has() evaluates the active org, confirmed above.
  const hasPremiumNode = graph.nodes.some(
    (node) => nodeRegistry[node.data.type]?.isPremium
  )
  if (hasPremiumNode && !has({ plan: "pro" })) {
    throw new Error(
      "This workflow uses a Pro-only node. Upgrade to Pro to run it."
    )
  }

  const problems = validateGraph(graph)
  if (problems.length > 0) {
    throw new Error(problems[0])
  }

  await saveWorkflowGraph({ orgId, id, graph })

  const handle = await tasks.trigger<typeof runWorkflowTask>(
    "run-workflow",
    { workflowId: id, orgId },
    { tags: [`workflow:${id}`] }
  )

  return handle
}

export async function cancelWorkflowRunAction(runId: string) {
  const { userId, orgId } = await auth()

  if (!userId || !orgId) {
    throw new Error("No active organization")
  }

  await runs.cancel(runId)
}
