"use client";

import type { FieldDef } from "@/lib/objects";
import { Input, Select, Textarea } from "@/components/ui";
import { ReferencePicker } from "./ReferencePicker";
import type { UserOption } from "./FieldValue";

/** Editable control for a field. Values are kept as strings/booleans and coerced on the server. */
export function FieldInput({ field, value, label, onChange, users, id, onLabel }: {
  field: FieldDef; value: unknown; label?: string | null; onChange: (v: unknown) => void; users: UserOption[]; id?: string;
  onLabel?: (label: string | null) => void;
}) {
  const str = value == null ? "" : String(value);
  switch (field.type) {
    case "textarea":
      return <Textarea id={id} value={str} onChange={(e) => onChange(e.target.value)} />;
    case "picklist":
      return (
        <Select id={id} value={str} onChange={(e) => onChange(e.target.value)}>
          <option value="">— None —</option>
          {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      );
    case "boolean":
      return (
        <label className="flex h-8 items-center gap-2 text-[13px]">
          <input id={id} type="checkbox" checked={value === true || value === "true"} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-brand-600" />
          {field.label}
        </label>
      );
    case "user":
      return (
        <Select id={id} value={str} onChange={(e) => onChange(e.target.value)}>
          <option value="">— Unassigned —</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </Select>
      );
    case "reference":
      return <ReferencePicker object={field.reference!} value={str || null} label={label} onChange={(v, l) => { onChange(v); onLabel?.(l); }} />;
    case "date":
      return <Input id={id} type="date" value={str.slice(0, 10)} onChange={(e) => onChange(e.target.value)} />;
    case "datetime":
      return <Input id={id} type="datetime-local" value={str ? str.slice(0, 16) : ""} onChange={(e) => onChange(e.target.value)} />;
    case "number": case "currency": case "percent":
      return <Input id={id} type="number" step="any" inputMode="decimal" value={str} onChange={(e) => onChange(e.target.value)} />;
    case "email":
      return <Input id={id} type="email" value={str} onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input id={id} type="text" value={str} onChange={(e) => onChange(e.target.value)} />;
  }
}
