"use client";

import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { OBJECTS, optionLabel, optionTone, type FieldDef } from "@/lib/objects";
import { fmtCurrency, fmtDate, fmtDateTime, fmtNumber } from "@/lib/format";
import { Badge } from "@/components/ui";

export type UserOption = { id: string; name: string; color: string };

/** Read-only rendering of a field value, shared by list views, related lists and the record page. */
export function FieldValue({ field, row, users }: { field: FieldDef; row: Record<string, unknown>; users?: UserOption[] }) {
  const v = row[field.key];
  if (field.type === "boolean") {
    return v ? <Check size={15} className="text-emerald-600" /> : <Minus size={15} className="text-slate-300" />;
  }
  if (v == null || v === "") return <span className="text-slate-300">—</span>;
  switch (field.type) {
    case "currency": return <span className="tabular">{fmtCurrency(v)}</span>;
    case "number": return <span className="tabular">{fmtNumber(v)}</span>;
    case "percent": return <span className="tabular">{fmtNumber(v)}%</span>;
    case "date": return <span className="tabular">{fmtDate(v)}</span>;
    case "datetime": return <span className="tabular">{fmtDateTime(v)}</span>;
    case "picklist": return <Badge tone={optionTone(field, v)}>{optionLabel(field, v)}</Badge>;
    case "email": return <a href={`mailto:${v}`} className="text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>{String(v)}</a>;
    case "phone": return <a href={`tel:${v}`} className="text-slate-700 hover:underline">{String(v)}</a>;
    case "url": return <a href={String(v)} target="_blank" rel="noreferrer noopener" className="text-brand-700 hover:underline">{String(v).replace(/^https?:\/\//, "")}</a>;
    case "reference": {
      const ref = OBJECTS[field.reference!];
      const label = (row[`${field.key}__label`] as string) || "View record";
      return <Link href={`/${ref.slug}/${v}`} className="text-brand-700 hover:underline">{label}</Link>;
    }
    case "user": {
      const label = (row[`${field.key}__label`] as string) ?? users?.find((u) => u.id === v)?.name ?? "";
      return <span>{label}</span>;
    }
    default: return <span className="whitespace-pre-wrap">{String(v)}</span>;
  }
}
