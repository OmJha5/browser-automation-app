import { Resend } from "resend"

let client: Resend | undefined

// Lazily create the client so build-time indexing (e.g. Trigger.dev deploy)
// can import task modules before runtime env vars are injected.
export function getResend() {
  if (!client) {
    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) throw new Error("RESEND_API_KEY is not set")
    client = new Resend(apiKey)
  }
  return client
}
