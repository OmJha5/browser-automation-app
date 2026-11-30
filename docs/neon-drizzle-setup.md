# Neon + Drizzle ORM Integration Guide

A step-by-step reference of the exact workflow used to connect **Neon Serverless Postgres** and **Drizzle ORM** in this project (and reusable with any ORM such as Drizzle or Prisma).

---

## Step 1: Create & Link a Neon Project via Neon CLI

Docs: [Neon CLI — `link`](https://neon.com/docs/cli/link)

1. Go to [Neon Console](https://console.neon.tech) → **Account Settings → API Keys** and create a personal API key.
   *(Using `--api-key` also avoids browser OAuth callback issues.)*
2. Run inside your project directory:
   ```bash
   npx neon@latest link --api-key YOUR_NEON_API_KEY
   ```
3. In the interactive prompts:
   - Choose your Neon organization.
   - Choose **`+ Create new project`** (or select an existing project) and pick a region.
   - Answer **`n`** when asked whether to create `neon.ts` (not needed unless managing Neon infrastructure as code).

### What this does automatically
- Creates `.neon` (stores `orgId`, `projectId`, `branch`) and adds `.neon` to `.gitignore`.
- Pulls your database environment variables into `.env.local`:
  - `DATABASE_URL` *(pooled connection — used by the running Next.js app)*
  - `DATABASE_URL_UNPOOLED` *(direct connection — used by schema migrations/DDL)*
  - `NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX`

---

## Step 2: Install Neon Agent Skills (for Antigravity / Gemini, Claude Code, etc.)

Docs: [Neon Agent Skills](https://neon.com/docs/ai/agent-skills)

If `.claude/skills` doesn't have Neon skills yet (or you want to add/sync them across agents):

```bash
npx neon@latest skills
# or via the skills CLI:
npx skills add neondatabase/agent-skills
```

- Select the skills you need (e.g. `neon`, `neon-postgres`).
- Select **Claude Code** along with your other agents (Antigravity, Gemini CLI, etc.).

### What this does automatically
- Downloads the actual skill files (`SKILL.md`, references) into `.agents/skills/` (skipping any skill that is already installed).
- Creates **symbolic links** inside `.claude/skills/<skill-name>` pointing to `../../.agents/skills/<skill-name>` so Claude Code sees them too without duplicating files.
- Updates `skills-lock.json` with the installed skill sources, commits, and hashes.

---

## Step 3: Prompt Your AI Agent Using Neon's Example Prompt

Because your AI agent now has:
- Neon skills (`neon`, `neon-postgres`) in `.agents/skills/` (and `.claude/skills/`), and
- Valid `DATABASE_URL` + `DATABASE_URL_UNPOOLED` values in `.env.local`,

copy the example prompt directly from the [Neon Agent Skills](https://neon.com/docs/ai/agent-skills#example-prompts) page and send it to your AI coding agent:

```text
Set up Drizzle ORM with Neon
```

*(This same pattern works for any ORM — for example, `Set up Prisma ORM with Neon` if using Prisma instead.)*

---

## Step 4: What the Drizzle Integration Sets Up

1. **Packages (`package.json`):**
   - Runtime: `drizzle-orm`, `@neondatabase/serverless`
   - Dev tools: `drizzle-kit`, `dotenv`
   - Scripts: `db:generate`, `db:migrate`, `db:push`, `db:studio`
2. **Database Schema (`lib/db/schema.ts`):**
   - Defines Postgres tables in TypeScript (starting with `users`) with `casing: "snake_case"` and inferred TypeScript types (`$inferSelect`, `$inferInsert`).
3. **App Database Client (`lib/db/index.ts`):**
   - Connects `@neondatabase/serverless` (`neon(process.env.DATABASE_URL)`) to `drizzle(...)` using the pooled `DATABASE_URL`.
4. **Drizzle Kit Config (`drizzle.config.ts`):**
   - Loads `.env.local` via `dotenv`.
   - Points `dbCredentials.url` to `DATABASE_URL_UNPOOLED ?? DATABASE_URL` so schema changes run over a direct connection.
5. **Syncing Schema to Neon:**
   - **Development (fast prototyping, no migration files):**
     ```bash
     npm run db:push
     ```
   - **Production / Saved SQL Migrations:**
     ```bash
     npm run db:generate   # generates .sql migration files in lib/db/migrations/
     npm run db:migrate    # runs un-applied .sql migrations against Neon
     ```

---

## Deployment Checklist (Railway)

- Add `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to your Railway **Variables** before deploying.
- Ensure migrations (`npm run db:migrate`) are applied to your production Neon branch before serving traffic.
