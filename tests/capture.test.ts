import { describe, expect, it } from "vitest";
import { normalizeCapture } from "@/lib/capture";

describe("lead capture normalization", () => {
  it("maps common form names and splits a single name field", () => {
    const r = normalizeCapture({ name: "Ada King Lovelace", Email: "ada@analytical.co.uk", "Company Name": "Analytical Ltd", job_title: "CTO" });
    expect(r.values).toMatchObject({ firstName: "Ada King", lastName: "Lovelace", email: "ada@analytical.co.uk", company: "Analytical Ltd", title: "CTO" });
  });

  it("accepts camelCase JSON keys", () => {
    const r = normalizeCapture({ firstName: "Grace", lastName: "Hopper", email: "grace@navy.mil", company: "Navy" });
    expect(r.values).toMatchObject({ firstName: "Grace", lastName: "Hopper", company: "Navy" });
  });

  it("derives the company from a work email but not from a free mailbox", () => {
    expect(normalizeCapture({ email: "sam@acme.io" }).values.company).toBe("acme");
    expect(normalizeCapture({ email: "sam@gmail.com" }).values.company).toBe("Not given");
    expect(normalizeCapture({ email: "sam@gmail.com" }).values.lastName).toBe("sam");
  });

  it("maps sources and UTM parameters, defaulting to Website", () => {
    expect(normalizeCapture({ email: "a@b.io" }).values.source).toBe("Website");
    expect(normalizeCapture({ email: "a@b.io", source: "webinar" }).values.source).toBe("Webinar");
    expect(normalizeCapture({ email: "a@b.io", source: "TikTok" }).values.source).toBe("Website");
    expect(normalizeCapture({ email: "a@b.io", utm_source: "linkedin" }).values.source).toBe("Paid Ads");
    expect(normalizeCapture({ email: "a@b.io", utm_medium: "cpc" }).values.source).toBe("Paid Ads");
  });

  it("picks up campaign, message, custom fields and the honeypot", () => {
    const r = normalizeCapture({ email: "a@b.io", utm_campaign: "Q4 Founder Cold Email", message: "Call me", "cf.utm_campaign": "q4", _hp: "" });
    expect(r.campaign).toBe("Q4 Founder Cold Email");
    expect(r.note).toBe("Call me");
    expect(r.values["cf.utm_campaign"]).toBe("q4");
    expect(r.honeypot).toBe(false);
    expect(normalizeCapture({ email: "a@b.io", _hp: "spam" }).honeypot).toBe(true);
  });
});
