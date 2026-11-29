import { clerkMiddleware } from "@clerk/nextjs/server"

export default clerkMiddleware()

// It is a Next.js filter controlling which URLs trigger proxy.ts, so you don't run auth logic on every CSS/image request:
export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
}
