import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";

import * as schema from "./schema";

type Database = NeonHttpDatabase<typeof schema>;

let instance: Database | undefined;

function getDb(): Database {
  if (!instance) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    // Pooled HTTP connection — safe for serverless/edge and Next.js Server Components.
    const sql = neon(url);
    instance = drizzle({ client: sql, schema, casing: "snake_case" });
  }
  return instance;
}

// Defer reading DATABASE_URL until first query so build-time indexing
// (e.g. Trigger.dev deploy) can import task modules without runtime env vars.
export const db: Database = new Proxy({} as Database, {
  get(_target, prop, receiver) {
    const target = getDb();
    const value = Reflect.get(target, prop, receiver);
    return typeof value === "function" ? value.bind(target) : value;
  },
});

export { schema };
