import "server-only";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { authDirectory, type TenantContext } from "@/db/client";

/**
 * Demo session: a signed cookie that names the signed-in user. The workspace
 * switcher lets you hop between seeded users and organizations to see tenant
 * isolation in action. Swap this module for your identity provider (Auth.js,
 * Clerk, WorkOS…) in production; everything else only depends on getSession().
 */
const COOKIE = "ssc_session";
const secret = () => process.env.SESSION_SECRET ?? "dev-only-insecure-secret";

function sign(value: string) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

export function encodeSession(userId: string) {
  return `${userId}.${sign(userId)}`;
}

function decodeSession(raw: string | undefined): string | null {
  if (!raw) return null;
  const [userId, sig] = raw.split(".");
  if (!userId || !sig) return null;
  const expected = Buffer.from(sign(userId));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? userId : null;
}

export type Session = TenantContext & {
  userName: string;
  userEmail: string;
  role: string;
  orgName: string;
};

export const getSession = cache(async (): Promise<Session> => {
  const directory = await authDirectory();
  if (directory.length === 0) throw new Error("No users found. Run `npm run db:seed` first.");
  const store = await cookies();
  const userId = decodeSession(store.get(COOKIE)?.value);
  const u = directory.find((d) => d.user_id === userId) ?? directory[0];
  return {
    orgId: u.organization_id,
    userId: u.user_id,
    userName: u.full_name,
    userEmail: u.email,
    role: u.role,
    orgName: u.organization_name,
  };
});

export const SESSION_COOKIE = COOKIE;
