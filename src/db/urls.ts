/**
 * Resolves the two Postgres connection strings from the environment.
 *
 * Local dev sets DATABASE_ADMIN_URL and DATABASE_URL explicitly (see .env.example).
 * On Vercel with the Neon integration, DATABASE_URL / DATABASE_URL_UNPOOLED (or
 * POSTGRES_URL / POSTGRES_URL_NON_POOLING, depending on the integration) are the
 * *owner* role, so we derive the least-privilege app URL from DATABASE_URL by
 * swapping in APP_DB_USER (default crm_app) and APP_DB_PASSWORD.
 */
export function adminDatabaseUrl(): string {
  const url =
    process.env.DATABASE_ADMIN_URL ??
    process.env.DATABASE_URL_UNPOOLED ??
    process.env.POSTGRES_URL_NON_POOLING;
  if (!url) {
    throw new Error(
      "Set DATABASE_ADMIN_URL (or DATABASE_URL_UNPOOLED / POSTGRES_URL_NON_POOLING) for migrations/seeding",
    );
  }
  return url;
}

export function appDatabaseUrl(): string {
  const base = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!base) throw new Error("DATABASE_URL (or POSTGRES_URL) is not set (see .env.example)");
  const password = process.env.APP_DB_PASSWORD;
  if (!password) return base;
  const u = new URL(base);
  u.username = encodeURIComponent(process.env.APP_DB_USER ?? "crm_app");
  u.password = encodeURIComponent(password);
  return u.toString();
}

/** PgBouncer in transaction mode (e.g. Neon "-pooler" hosts) can't use named prepared statements. */
export function isPooled(url: string): boolean {
  return new URL(url).hostname.includes("-pooler");
}
