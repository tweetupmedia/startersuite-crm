"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import type { CrmObject } from "@/db/schema";
import type { RelatedBlock } from "@/lib/data/records";
import { OBJECTS, type FieldDef } from "@/lib/objects";
import { encodeFilters } from "@/lib/filters";
import { Card } from "@/components/ui";
import { FieldValue, type UserOption } from "@/components/records/FieldValue";
import { NewRecordModal } from "@/components/records/NewRecordModal";
import { ObjectIcon } from "@/components/records/ObjectIcon";

/** Right column: linked-record cards with counts, quick create, hover previews and "View all". */
export function RelatedLists({ blocks, parentId, parentName, users, fieldsByObject }: {
  blocks: RelatedBlock[]; parentId: string; parentName: string; users: UserOption[]; fieldsByObject: Record<string, FieldDef[]>;
}) {
  const [creating, setCreating] = useState<RelatedBlock | null>(null);
  if (!blocks.length) return null;
  return (
    <>
      {blocks.map((b) => {
        const child = OBJECTS[b.object];
        const viewAll = `/${b.slug}?f=${encodeFilters([{ field: b.fkField, op: "eq", value: parentId }])}`;
        const previewFields = (fieldsByObject[b.object] ?? []).filter((f) => child.highlights.includes(f.key));
        return (
          <Card key={b.key} bodyClassName="p-0"
            title={<span className="flex items-center gap-2"><ObjectIcon object={b.object} size={20} />{b.title} ({b.total})</span>}
            actions={<button onClick={() => setCreating(b)} className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-brand-700" title={`New ${child.label}`}><Plus size={15} /></button>}>
            {b.rows.length === 0 ? (
              <p className="px-4 py-4 text-xs text-slate-500">No {b.title.toLowerCase()} yet.</p>
            ) : (
              <ul>
                {b.rows.map((r) => (
                  <li key={r.id} className="hover-host relative border-b border-slate-100 px-4 py-2.5 last:border-b-0 hover:bg-slate-50">
                    <Link href={`/${b.slug}/${r.id}`} className="text-[13px] font-medium text-brand-700 hover:underline">{r.name || "(untitled)"}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      {b.columns.map((c) => <span key={c.key} className="inline-flex items-center gap-1"><span className="text-slate-400">{c.label}:</span><FieldValue field={c} row={r} users={users} /></span>)}
                    </div>
                    {/* Hover preview */}
                    <div className="hover-card absolute right-full top-0 z-30 mr-2 w-64 rounded-lg border border-slate-200 bg-white p-3 shadow-xl">
                      <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold"><ObjectIcon object={b.object} size={18} />{r.name}</p>
                      <dl className="space-y-1.5 text-xs">
                        {previewFields.map((f) => (
                          <div key={f.key} className="flex justify-between gap-3"><dt className="text-slate-500">{f.label}</dt><dd className="truncate text-right"><FieldValue field={f} row={r} users={users} /></dd></div>
                        ))}
                      </dl>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {b.total > 0 && (
              <Link href={viewAll} className="block border-t border-slate-100 px-4 py-2 text-center text-xs font-medium text-brand-700 hover:bg-slate-50">View all</Link>
            )}
          </Card>
        );
      })}
      {creating && (
        <NewRecordModal
          open
          object={creating.object as CrmObject}
          fields={fieldsByObject[creating.object] ?? []}
          users={users}
          onClose={() => setCreating(null)}
          preset={{ [creating.fkField]: parentId }}
          presetLabels={{ [creating.fkField]: parentName }}
        />
      )}
    </>
  );
}
