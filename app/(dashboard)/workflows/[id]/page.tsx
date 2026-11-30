import { auth } from "@clerk/nextjs/server"

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await auth.protect()
  const { id } = await params

  return <div>{id}</div>
}
