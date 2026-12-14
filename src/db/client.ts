import "server-only";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import { appDatabaseUrl, isPooled } from "./urls";

const globalForDb = globalThis as unknown as { __crmPg?: ReturnType<typeof postgres> };

function makeClient() {
  const url = appDatabaseUrl();
  return postgres(url, { max: 10, onnotice: () => {}, prepare: !isPooled(url) });
}

// Reuse one pool across hot reloads in development.
const client = globalForDb.__crmPg ?? makeClient();
if (process.env.NODE_ENV !== "production") globalForDb.__crmPg = client;

export const db = drizzle(client, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type TenantContext = { orgId: string; userId: string };

/**
 * Runs `fn` in a transaction whose Postgres session variables identify the tenant
 * and user. Every RLS policy keys off app.current_org_id, so any query issued
 * through `tx` can only see or write that organization's rows.
 */
export async function withTenant<T>(ctx: TenantContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.current_org_id', ${ctx.orgId}, true), set_config('app.current_user_id', ${ctx.userId}, true)`,
    );
    return fn(tx);
  });
}

/** Unscoped access for the sign-in directory only (a SECURITY DEFINER function). */
export async function authDirectory() {
  const rows = await db.execute<{
    user_id: string; full_name: string; email: string; role: string; organization_id: string; organization_name: string;
  }>(sql`select * from auth_directory()`);
  return [...rows];
}
