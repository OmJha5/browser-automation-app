import { auth } from "@clerk/nextjs/server"

export default async function Test() {
    await auth.protect()
  return <div>Test Page</div>
}
