import { auth, currentUser } from "@clerk/nextjs/server"
import { NextResponse } from "next/server"

import { liveblocks } from "@/lib/liveblocks"

export async function POST() {
  const { userId, orgId } = await auth()
  if (!userId || !orgId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const user = await currentUser()
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Identify the user with an ID token. Permissions are resolved per-room
  // from the user's groups — scope access to their Clerk organization.
  const { status, body } = await liveblocks.identifyUser(
    {
      userId,
      groupIds: [orgId],
      organizationId: orgId,
    },
    {
      userInfo: {
        name:
          user.fullName ??
          user.username ??
          user.primaryEmailAddress?.emailAddress ??
          "Anonymous",
        avatar: user.imageUrl,
      },
    }
  )

  try {
    return NextResponse.json(JSON.parse(body), { status })
  } catch {
    return NextResponse.json({ error: body }, { status })
  }
}
