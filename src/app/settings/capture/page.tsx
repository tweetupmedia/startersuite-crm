import Link from "next/link";
import { headers } from "next/headers";
import { getSession } from "@/lib/session";
import { withTenant } from "@/db/client";
import { listCampaignOptions } from "@/lib/data/campaigns";
import { Card } from "@/components/ui";

export const metadata = { title: "Lead Capture" };

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className={ok ? "text-emerald-600" : "text-amber-600"}>{ok ? "✓" : "•"}</span>
      <span>{children}</span>
    </li>
  );
}

export default async function CapturePage() {
  const session = await getSession();
  const campaigns = await withTenant(session, (tx) => listCampaignOptions(tx));
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host") ?? "your-crm.example.com"}`;
  const endpoint = `${base}/api/v1/leads`;
  const slug = process.env.LEAD_CAPTURE_ORG_SLUG;
  const origins = (process.env.LEAD_CAPTURE_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const exampleCampaign = campaigns.find((c) => c.status === "active")?.name ?? "Your campaign name";

  const snippet = `<form action="${endpoint}" method="POST">
  <input name="first_name" placeholder="First name">
  <input name="last_name" placeholder="Last name" required>
  <input name="email" type="email" placeholder="Work email" required>
  <input name="company" placeholder="Company">
  <textarea name="message" placeholder="How can we help?"></textarea>
  <!-- attribution: a campaign name, or pass utm_campaign from the page URL -->
  <input type="hidden" name="campaign" value="${exampleCampaign}">
  <!-- where to send the visitor afterwards (must be on an allowed origin) -->
  <input type="hidden" name="_redirect" value="${origins[0] ?? "https://example.com"}/thanks">
  <!-- spam trap: keep hidden -->
  <input name="_hp" style="display:none" tabindex="-1" autocomplete="off">
  <button type="submit">Talk to us</button>
</form>`;

  const curl = `curl -X POST ${endpoint} \\
  -H "Authorization: Bearer $LEAD_CAPTURE_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Ada Lovelace","email":"ada@example.com","company":"Analytical Ltd","source":"Webinar","campaign":"${exampleCampaign}"}'`;

  return (
    <div className="space-y-4 p-5">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">Setup</p>
          <h1 className="text-lg font-semibold">Lead capture</h1>
          <p className="max-w-2xl text-xs text-slate-500">
            Website forms and tools like Zapier create leads here. A repeat email adds a note to the existing lead or contact instead of a duplicate.
            Tag a submission with a campaign to see it in <Link href="/marketing" className="text-brand-700 hover:underline">What Converts</Link>.
          </p>
        </div>
        <Link href="/settings/fields" className="text-xs text-brand-700 hover:underline">Custom fields →</Link>
      </div>

      <Card title="Setup status">
        <ul className="space-y-1.5 text-[13px]">
          <Status ok={!!slug}>
            {slug ? <>Leads go to the organization <code>{slug}</code>.</> : <>Set <code>LEAD_CAPTURE_ORG_SLUG</code> to the slug of our workspace.</>}
          </Status>
          <Status ok={!!process.env.LEAD_CAPTURE_API_KEY}>
            <code>LEAD_CAPTURE_API_KEY</code> {process.env.LEAD_CAPTURE_API_KEY ? "is set, for server-to-server calls (Zapier, scripts)." : "is not set. Set a long random value to allow API calls."}
          </Status>
          <Status ok={origins.length > 0}>
            {origins.length ? <>Browser forms are accepted from {origins.join(", ")}.</> : <>Set <code>LEAD_CAPTURE_ALLOWED_ORIGINS</code> (comma-separated, e.g. https://www.example.com) to accept forms on our website.</>}
          </Status>
          <Status ok={false}>
            The endpoint has to be reachable from the internet. With Vercel Authentication on, add <code>/api/v1/leads</code> to the deployment protection exceptions, or post through a protection bypass.
          </Status>
        </ul>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="HTML form for our website">
          <pre className="overflow-x-auto rounded-md bg-slate-900 p-3 text-[11.5px] leading-relaxed text-slate-100">{snippet}</pre>
        </Card>
        <Card title="API (Zapier, scripts)">
          <pre className="overflow-x-auto rounded-md bg-slate-900 p-3 text-[11.5px] leading-relaxed text-slate-100">{curl}</pre>
          <p className="mt-2 text-xs text-slate-500">
            Accepted fields: name or first_name/last_name, email, phone, company, title, website, industry, city, country, source, message,
            campaign (name or id), utm_source/utm_medium/utm_campaign, and custom fields as <code>cf.&lt;key&gt;</code>. Responses: 201 created, 200 matched an existing record, 422 invalid.
          </p>
        </Card>
      </div>
    </div>
  );
}
