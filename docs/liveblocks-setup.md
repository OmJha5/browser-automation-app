# Liveblocks + React Flow Setup

High-level, end-to-end reference for how Liveblocks real-time collaboration, ID-token auth, organization isolation, user resolution, cursors, and node syncing work in this app.

---

## 1. Who Wraps Whom (4 Layers)

In `app/(dashboard)/workflows/[id]/page.tsx` and `features/workflows/components/room.tsx`:

```tsx
<LiveblocksProvider
  throttle={16}
  authEndpoint="/api/liveblocks/auth"
  resolveUsers={resolveLiveblocksUsers}
>                                     // 1. Liveblocks client config (registers auth & user lookup)
  <RoomProvider id={roomId}>          // 2. Joins ONE room (this workflow's id)
    <ClientSideSuspense>              // 3. Shows <Spinner /> until room connects & Storage loads
      <WorkflowShell />               // 4. Already server-rendered, revealed once room is ready
    </ClientSideSuspense>
  </RoomProvider>
</LiveblocksProvider>
```

> **Server vs. Client note:** `Page` and `WorkflowShell` are rendered on the **server** in one pass and passed into `<Room>` as `children`. `<ClientSideSuspense>` simply hides `children` behind `<Spinner />` while Liveblocks connects — `<Room>` does **not** make another server call to fetch `WorkflowShell`.

---

## 2. Two-Layer Security & Auth Flow

When a user opens `/workflows/wf_123`:

### Layer 1 — Database Check & Room Lock (`app/(dashboard)/workflows/[id]/page.tsx`)
1. `await auth.protect()` checks that the user is signed in via Clerk.
2. `await getWorkflow(orgId, id)` checks Neon Postgres to confirm the workflow **exists** and **belongs to this Clerk org** (`notFound()` otherwise).
   - *Why this matters:* Without the DB check first, someone from another org could visit `/workflows/wf_123` before the owner did, causing `getOrCreateRoom` to create the room locked to the attacker's org (or create junk rooms for fake URLs).
3. `await liveblocks.getOrCreateRoom(id, { organizationId: orgId, defaultAccesses: [], groupsAccesses: { [orgId]: ["room:write"] }, metadata: { title: workflow.name } })` creates/fetches the room as **private** (`defaultAccesses: []`) and only grants `"room:write"` to `orgId`.
   - *Note:* `getOrCreateRoom` only sets permissions when **creating** a new room — if an existing room needs permission changes, delete/reset it or use `updateRoom`.

### Layer 2 — WebSocket ID-Token Auth (`POST /api/liveblocks/auth`)
1. `<LiveblocksProvider>` only *stores* `authEndpoint` on mount; when `<RoomProvider id="wf_123">` connects, the browser automatically sends `POST /api/liveblocks/auth`.
2. `app/api/liveblocks/auth/route.ts` verifies Clerk `userId`, `orgId`, and `currentUser()`, then calls:
   ```ts
   liveblocks.identifyUser(
     { userId, groupIds: [orgId], organizationId: orgId },
     { userInfo: { name, avatar } }
   )
   ```
   *(Because `body` returned by `identifyUser` is already a JSON string, `route.ts` parses it with `JSON.parse(body)` before passing it to `NextResponse.json(..., { status })`, with a `catch` fallback.)*
3. Liveblocks Cloud checks **both** on the ID token before allowing WebSocket entry:
   - **Workspace check:** Does `organizationId` match the room's `organizationId`?
   - **Permission check:** Does `groupIds` match the room's `groupsAccesses` (`room:write`)?

---

## 3. Resolving Users, `AvatarStack`, & `Cursors`

1. `<LiveblocksProvider resolveUsers={resolveLiveblocksUsers}>` does **not** run at mount — it only registers the callback for later.
2. Once `<RoomProvider>` joins the room and `<ClientSideSuspense>` reveals `<Canvas />`:
   - **`<AvatarStack />`** (top-right `<Panel>` in `canvas.tsx`) renders **`useSelf()` first (your own user on top)**, followed by `useOthers()`.
   - **`<Cursors />`** renders other connected users' pointers (`useOther` → `useUser(userId)`).
3. Whenever `<AvatarStack />` or `<Cursors />` needs display info (`name`, `avatar`) for Clerk `userIds` in the room, Liveblocks calls **`resolveLiveblocksUsers({ userIds })`** (`features/workflows/lib/resolve-users.ts`).
4. `resolveLiveblocksUsers` sends `POST /api/liveblocks/users` via `axios`:
   - `app/api/liveblocks/users/route.ts` checks Clerk `userId` + `orgId`, queries `clerkClient().users.getUserList({ userId: ids, organizationId: [orgId], limit: ids.length })`, and returns `(UserInfo | null)[]` in the **exact same order and length** as `userIds`.
   - `resolveLiveblocksUsers` maps JSON `null` → `undefined` (`data.map((user) => user ?? undefined)`).
   - *Why `undefined` stays in its slot:* Liveblocks matches results by array index. Keeping `undefined` in place prevents shifting other users' avatars into the wrong slot and safely displays unknown/removed users as `"Anonymous"`.

---

## 4. Real-Time Updates: Storage vs. Presence

| Data | Liveblocks Feature | Persistence | How It Syncs |
| :--- | :--- | :--- | :--- |
| **Nodes & Edges** (`useLiveblocksFlow`) | **Storage** | **Saved permanently** in Liveblocks Cloud under `roomId` | Empty rooms initialize with `initialNodes` (`Start`) once. Changes broadcast over WebSocket to everyone in the room. |
| **Mouse Cursors** (`<Cursors />`) | **Presence** | **Temporary only** (gone when tab closes) | Sends only `{ x, y }` coordinates (throttled up to every `16ms` ≈ 60fps). |

### How teammates know "User A" moved their cursor (and node)
- Your browser does **not** re-send your name every 16ms — it only sends `{ x, y }` coordinates over your authenticated WebSocket connection.
- Liveblocks Cloud already knows which `connectionId` and Clerk `userId` own that WebSocket, tags the `{ x, y }` update with `User A`, and broadcasts it to everyone else in the room.
- Other users' `<Cursors />` already cached `User A`'s name from `resolveUsers`, so they draw `User A`'s name next to `User A`'s moving cursor.
- **When you drag a node**, **both** updates are sent: your cursor `{ x, y }` updates **Presence** (temporary) while the node's `position: { x, y }` updates **Storage** (saved permanently).
- *(Tip: With only 1 node on screen, `<ReactFlow fitView>` re-centers that node on refresh, so a moved single node still appears centered visually even though its new `{ x, y }` coordinates were saved.)*

---

## 5. TypeScript Global Types (`liveblocks.config.ts`)

`liveblocks.config.ts` has zero runtime code — it uses `declare global { interface Liveblocks { UserMeta: ... } }` + `export {}`. Because `tsconfig.json` includes `"**/*.ts"`, TypeScript merges your `UserMeta` into Liveblocks' global `Liveblocks` interface during IDE checks, `npm run typecheck`, and `npm run build`, giving `useSelf()`, `useOthers()`, and API route types typed `id`, `info.name`, and `info.avatar` without ever importing `liveblocks.config.ts`.

---

## 6. Files Involved

- `liveblocks.config.ts` — Global TypeScript `Liveblocks.UserMeta` types.
- `lib/liveblocks.ts` — Server-side `Liveblocks` client (`@liveblocks/node`, `LIVEBLOCKS_SECRET_KEY`).
- `app/(dashboard)/workflows/[id]/page.tsx` — Verifies Clerk auth + Neon DB workflow ownership, creates/locks the private org room via `liveblocks.getOrCreateRoom`.
- `app/api/liveblocks/auth/route.ts` — Clerk-protected `POST` route issuing Liveblocks ID tokens scoped to `userId`, `groupIds: [orgId]`, and `organizationId: orgId`.
- `app/api/liveblocks/users/route.ts` — Clerk-protected `POST` route resolving `{ userIds }` within the caller's `orgId` into `{ name, avatar } | null`.
- `features/workflows/lib/resolve-users.ts` — Client helper (`axios.post`) mapping `null` entries to `undefined` for `LiveblocksProvider.resolveUsers`.
- `features/workflows/components/room.tsx` — Client wrapper (`LiveblocksProvider`, `RoomProvider`, `ClientSideSuspense` with `<Spinner />`).
- `features/workflows/components/canvas.tsx` — Connects React Flow to Liveblocks via `useLiveblocksFlow`, renders `<Cursors />` and `<Panel position="top-right"><AvatarStack /></Panel>`.
