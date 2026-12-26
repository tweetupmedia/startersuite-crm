/**
 * Applies db/migrations/*.sql in order using the admin (owner) connection,
 * then provisions the least-privilege application role that the Next.js app uses.
 *
 *   npm run db:migrate            apply pending migrations
 *   npm run db:migrate -- --reset drop and recreate the public schema first
 */
import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { adminDatabaseUrl, appDatabaseUrl } from "../src/db/urls";

const adminUrl = adminDatabaseUrl();
const appUrl = appDatabaseUrl();

const sql = postgres(adminUrl, { onnotice: () => {} });
const dir = path.join(process.cwd(), "db", "migrations");

async function main() {
  if (process.argv.includes("--reset")) {
    console.log("Resetting schema public…");
    await sql.unsafe("drop schema public cascade; create schema public;");
  }

  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const applied = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));

  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (applied.has(file)) continue;
    console.log(`Applying ${file}`);
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(path.join(dir, file), "utf8"));
      await tx`insert into schema_migrations (name) values (${file})`;
    });
  }

  // Least-privilege runtime role: not the table owner, no BYPASSRLS, so every
  // query it runs is filtered by the tenant_isolation policies.
  const app = new URL(appUrl!);
  const role = decodeURIComponent(app.username);
  const password = decodeURIComponent(app.password);
  if (!/^[a-z_][a-z0-9_]*$/.test(role)) throw new Error(`Unsafe role name: ${role}`);
  const exists = await sql`select 1 from pg_roles where rolname = ${role}`;
  const pw = password.replaceAll("'", "''");
  await sql.unsafe(
    exists.length
      ? `alter role ${role} with login password '${pw}'`
      : `create role ${role} with login nosuperuser nobypassrls password '${pw}'`,
  );
  // Changing SUPERUSER needs a superuser, which hosted owners (e.g. Neon) are not,
  // so instead of re-asserting the attributes on an existing role we verify them.
  const [attrs] = await sql`select rolsuper or rolbypassrls as unsafe from pg_roles where rolname = ${role}`;
  if (attrs.unsafe) throw new Error(`App role "${role}" can bypass RLS; recreate it as NOSUPERUSER NOBYPASSRLS`);
  await sql.unsafe(`
    grant usage on schema public to ${role};
    grant select, insert, update, delete on all tables in schema public to ${role};
    revoke all on schema_migrations from ${role};
    grant usage, select on all sequences in schema public to ${role};
    grant execute on function auth_directory() to ${role};
    grant execute on function capture_org(text) to ${role};
  `);
  console.log(`Migrations complete. App role "${role}" is RLS-restricted.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
