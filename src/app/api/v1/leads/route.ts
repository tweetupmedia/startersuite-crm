import { timingSafeEqual } from "node:crypto";
import { normalizeCapture } from "@/lib/capture";
import { captureLead } from "@/lib/data/capture";
import { friendlyDbError } from "@/lib/data/mutations";

/**
 * Lead capture endpoint for our website forms and tools like Zapier.
 *
 *   POST /api/v1/leads
 *   - JSON or form-encoded body (see src/lib/capture.ts for accepted field names).
 *   - Server-to-server callers send `Authorization: Bearer $LEAD_CAPTURE_API_KEY`.
 *   - Browser forms on our own sites are accepted without the key when their
 *     Origin is listed in LEAD_CAPTURE_ALLOWED_ORIGINS; `_redirect` sends the
 *     visitor back to a thank-you page on that site.
 *
 * Leads land in the organization named by LEAD_CAPTURE_ORG_SLUG.
 */

const hits = new Map<string, { n: number; reset: number }>();
function rateLimited(key: string, limit = 20, windowMs = 60_000) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) hits.clear();
    return false;
  }
  return ++h.n > limit;
}

const allowedOrigins = () => (process.env.LEAD_CAPTURE_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);

function keyMatches(header: string | null) {
  const key = process.env.LEAD_CAPTURE_API_KEY;
  if (!key || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7).trim()), b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cors(origin: string | null): Record<string, string> {
  return origin && allowedOrigins().includes(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" }
    : {};
}

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const headers = cors(origin);
  const json = (status: number, body: object) => Response.json(body, { status, headers });

  const slug = process.env.LEAD_CAPTURE_ORG_SLUG;
  if (!slug) return json(503, { error: "Lead capture is not configured (set LEAD_CAPTURE_ORG_SLUG)." });

  const byKey = keyMatches(req.headers.get("authorization"));
  const byOrigin = !!origin && allowedOrigins().includes(origin.replace(/\/$/, ""));
  if (!byKey && !byOrigin) return json(401, { error: "Send Authorization: Bearer <LEAD_CAPTURE_API_KEY>, or post from an allowed website." });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!byKey && rateLimited(ip)) return json(429, { error: "Too many submissions. Try again in a minute." });

  let input: Record<string, unknown>;
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) input = await req.json();
    else input = Object.fromEntries((await req.formData()).entries());
  } catch {
    return json(400, { error: "Send JSON or a form-encoded body." });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return json(400, { error: "Body must be an object." });

  const redirect = typeof input._redirect === "string" ? input._redirect : null;
  const safeRedirect = redirect && (() => {
    try { return allowedOrigins().includes(new URL(redirect).origin) ? redirect : null; } catch { return null; }
  })();
  const done = (status: number, body: object) =>
    safeRedirect && !type.includes("application/json") ? Response.redirect(safeRedirect, 303) : json(status, body);

  const lead = normalizeCapture(input);
  if (lead.honeypot) return done(200, { ok: true }); // pretend success to bots
  if (!lead.values.email && !lead.values.phone) return json(422, { error: "Include an email or a phone number." });

  try {
    const r = await captureLead(slug, lead);
    if (!r.ok) return json(r.status, { error: r.error, fieldErrors: r.fieldErrors });
    return done(r.status === "created" ? 201 : 200, r);
  } catch (e) {
    return json(400, { error: friendlyDbError(e) });
  }
}
