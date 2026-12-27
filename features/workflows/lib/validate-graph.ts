import toposort from "toposort"

import { nodeRegistry } from "@/features/workflows/nodes/node-registry"
import type { WorkflowGraph } from "@/lib/db/schema"

// Problems knowable before a run — empty array means runnable. Pure (no db
// import) so the client can pre-flight the in-hand graph and toast, while the
// server reuses it as the save-time backstop.
export function validateGraph({ nodes, edges }: WorkflowGraph): string[] {
  const problems: string[] = []

  const triggers = nodes.filter((n) => n.data.kind === "trigger").length
  if (triggers !== 1) {
    problems.push(
      `A workflow needs exactly one Start trigger (found ${triggers}).`
    )
  }

  // The runner only executes nodes touching an edge, so with none Run is a no-op.
  let orderedIds: string[] = []
  if (edges.length === 0) {
    problems.push("Connect your nodes before running.")
  } else {
    const connected = new Set(edges.flatMap((e) => [e.source, e.target]))
    try {
      // toposort throws on a cycle — the run would otherwise fail mid-sort.
      orderedIds = toposort
        .array(
          nodes.map((n) => n.id),
          edges.map((e) => [e.source, e.target])
        )
        .filter((id) => connected.has(id))
    } catch {
      problems.push("Workflow has a cycle — remove the loop before running.")
      // Still check required fields on connected nodes even when a cycle exists.
      orderedIds = nodes.filter((n) => connected.has(n.id)).map((n) => n.id)
    }
  }

  // Check required fields on connected nodes only — orphans aren't executed.
  const byId = new Map(nodes.map((n) => [n.id, n]))
  for (const id of orderedIds) {
    const node = byId.get(id)
    if (!node) continue
    const def = nodeRegistry[node.data.type]
    for (const field of def.fields) {
      if (field.required && !node.data.values[field.key]?.trim()) {
        problems.push(
          `"${node.data.title}" is missing required field "${field.label}".`
        )
      }
    }
  }

  return problems
}
