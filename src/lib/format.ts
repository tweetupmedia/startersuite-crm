export const fmtCurrency = (v: unknown, compact = false, currency = "USD") => {
  if (v == null || v === "") return "";
  const n = Number(v);
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency, maximumFractionDigits: compact || Math.abs(n) >= 1000 || Number.isInteger(n) ? 0 : 2,
    notation: compact ? "compact" : "standard",
  }).format(n);
};

export const fmtNumber = (v: unknown) => (v == null || v === "" ? "" : new Intl.NumberFormat("en-US").format(Number(v)));

export const fmtPercent = (v: unknown, fromRatio = false) =>
  v == null || v === "" ? "" : `${Math.round(Number(v) * (fromRatio ? 100 : 1))}%`;

export const fmtDate = (v: unknown) => {
  if (!v) return "";
  const s = String(v);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

export const fmtDateTime = (v: unknown) => {
  if (!v) return "";
  return new Date(String(v)).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
};

export const fmtRelative = (v: unknown) => {
  if (!v) return "";
  const diff = new Date(String(v)).getTime() - Date.now();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 3600000) return rtf.format(Math.round(diff / 60000), "minute");
  if (abs < 86400000) return rtf.format(Math.round(diff / 3600000), "hour");
  if (abs < 30 * 86400000) return rtf.format(Math.round(diff / 86400000), "day");
  return fmtDate(v);
};

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
