import axios from "axios"
import type { ResolveUsersArgs } from "@liveblocks/client"

type UserInfo = Liveblocks["UserMeta"]["info"]

/** Resolve Liveblocks user IDs to display info via `/api/liveblocks/users`. */
export async function resolveLiveblocksUsers({
  userIds,
}: ResolveUsersArgs): Promise<(UserInfo | undefined)[] | undefined> {
  try {
    const { data } = await axios.post<(UserInfo | null)[]>(
      "/api/liveblocks/users",
      { userIds }
    )
    return data.map((user) => user ?? undefined)
  } catch {
    return undefined
  }
}
