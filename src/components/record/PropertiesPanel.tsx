"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronDown, ChevronRight, Info, Pencil } from "lucide-react";
import type { CrmObject } from "@/db/schema";
import { OBJECTS, type FieldDef } from "@/lib/objects";
import { updateRecordAction } from "@/app/actions";
import { Button } from "@/components/ui";
import { FieldInput } from "@/components/records/FieldInput";
import { FieldValue, type UserOption } from "@/components/records/FieldValue";
import { cn } from "@/lib/cn";

/** Left column: collapsible property groups with click-to-edit fields. */
export function PropertiesPanel({ objectKey, record, fields, users }: {
  objectKey: CrmObject; record: Record<string, unknown> & { id: string }; fields: FieldDef[]; users: UserOption[];
}) {
  const obj = OBJECTS[objectKey];
  const visible = fields.filter((f) => f.col !== "__name");
  const groups = obj.groups.filter((g) => visible.some((f) => (f.group ?? "About") === g));
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ System: true });

  return (
    <aside className="rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      {groups.map((g) => (
        <section key={g} className="border-b border-slate-100 last:border-b-0">
          <button onClick={() => setCollapsed((c) => ({ ...c, [g]: !c[g] }))} className="flex w-full items-center gap-1.5 px-4 py-2.5 text-left text-[13px] font-semibold text-slate-800 hover:bg-slate-50">
            {collapsed[g] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}{g === "About" ? `About this ${obj.label.toLowerCase()}` : g}
          </button>
          {!collapsed[g] && (
            <dl className="space-y-0.5 px-2 pb-3">
              {visible.filter((f) => (f.group ?? "About") === g).map((f) => (
                <InlineField key={f.key} objectKey={objectKey} recordId={record.id} field={f} record={record} users={users} />
              ))}
            </dl>
          )}
        </section>
      ))}
    </aside>
  );
}

function InlineField({ objectKey, recordId, field, record, users }: {
  objectKey: CrmObject; recordId: string; field: FieldDef; record: Record<string, unknown>; users: UserOption[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<unknown>(record[field.key]);
  const [label, setLabel] = useState<string | null>((record[`${field.key}__label`] as string) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const canEdit = !field.readOnly;

  const save = () => start(async () => {
    const r = await updateRecordAction(objectKey, recordId, { [field.key]: value });
    if (!r.ok) return setError(r.error);
    setError(null);
    setEditing(false);
    router.refresh();
  });
  const cancel = () => { setEditing(false); setError(null); setValue(record[field.key]); };

  if (editing) {
    return (
      <div className="rounded-md bg-brand-50/60 px-2 py-2" onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
        if (e.key === "Enter" && field.type !== "textarea") { e.preventDefault(); save(); }
      }}>
        <dt className="mb-1 text-[11.5px] font-medium text-slate-600">{field.label}{field.required && <span className="text-rose-600"> *</span>}</dt>
        <FieldInput field={field} value={value} label={label} users={users} onChange={setValue} onLabel={setLabel} />
        {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
        <div className="mt-2 flex justify-end gap-1.5">
          <Button size="sm" onClick={cancel}>Cancel</Button>
          <Button size="sm" variant="primary" disabled={pending} onClick={save}>Save</Button>
        </div>
      </div>
    );
  }
  return (
    <div
      className={cn("group flex items-start justify-between gap-2 rounded-md px-2 py-1.5", canEdit && "cursor-pointer hover:bg-slate-50")}
      onClick={() => canEdit && (setValue(record[field.key]), setEditing(true))}
    >
      <div className="min-w-0">
        <dt className="flex items-center gap-1 text-[11.5px] text-slate-500">
          {field.label}
          {field.helpText && <span title={field.helpText}><Info size={11} className="text-slate-400" /></span>}
        </dt>
        <dd className="mt-0.5 break-words text-[13px]"><FieldValue field={field} row={record} users={users} /></dd>
      </div>
      {canEdit && <Pencil size={12} className="mt-4 shrink-0 text-slate-300 opacity-0 group-hover:opacity-100" />}
    </div>
  );
}
