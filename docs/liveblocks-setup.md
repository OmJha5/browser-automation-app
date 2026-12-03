# Liveblocks + React Flow Setup

High-level reference for how Liveblocks real-time collaboration works in this app.

---

## 1. Who Wraps Whom (4 Layers)

In `app/(dashboard)/workflows/[id]/page.tsx` and `features/workflows/components/room.tsx`:

```tsx
<LiveblocksProvider>          // 1. Connects to your Liveblocks account
  <RoomProvider id={roomId}>  // 2. Joins ONE room (this workflow's id)
    <ClientSideSuspense>      // 3. Shows "Loading…" until room data arrives
      <WorkflowShell />       // 4. Your Canvas & Toolbar inside the room
    </ClientSideSuspense>
  </RoomProvider>
</LiveblocksProvider>
```

---

## 2. Step-by-Step Execution When User A & User B Open `/workflows/123`

1. **`LiveblocksProvider`** sets up the connection to Liveblocks Cloud (`throttle={16}` = send updates up to every 16ms for smooth 60fps dragging).
2. **`RoomProvider id="123"`** opens a live WebSocket to **Room `"123"`** (anyone opening `/workflows/123` joins the exact same room; `/workflows/456` is a separate room).
3. **`ClientSideSuspense`** pauses rendering `<Canvas />` and shows `Loading…` until the room connects and downloads the saved `nodes` & `edges` from Liveblocks Cloud.
4. **Inside `<Canvas />` (`features/workflows/components/canvas.tsx`):**
   - **`useLiveblocksFlow(...)`** acts like a shared `useState` stored on Liveblocks Cloud:
     - If Room `"123"` is empty, it saves `initialNodes` (`Start`).
     - When **User A** moves a node or connects a wire, `useLiveblocksFlow` sends that change over the WebSocket to Liveblocks, and Liveblocks pushes it to **User B** immediately.
   - **`<Cursors />`** broadcasts your mouse `(x, y)` position to everyone else in Room `"123"` and draws their cursors on your screen.

---

## 3. Files Involved

- `features/workflows/components/room.tsx` — Wraps the workflow page in `LiveblocksProvider`, `RoomProvider`, and `ClientSideSuspense`.
- `app/(dashboard)/workflows/[id]/page.tsx` — Passes the workflow `id` as `roomId` into `<Room>`.
- `features/workflows/components/canvas.tsx` — Connects React Flow to Liveblocks via `useLiveblocksFlow` and renders `<Cursors />`.
- `liveblocks.config.ts` — Declares global TypeScript types (`UserMeta`) so TypeScript merges them into Liveblocks hooks (`useOthers`, `useSelf`, etc.) across the project.
