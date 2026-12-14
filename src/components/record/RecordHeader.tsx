"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowRightLeft, Trash2 } from "lucide-react";
import type { CrmObject } from "@/db/schema";
import { OBJECTS, type FieldDef } from "@/lib/objects";
import { deleteRecordsAction } from "@/app/actions";
import { Badge, Button } from "@/components/ui";
import { FieldValue, type UserOption } from "@/components/records/FieldValue";
import { ObjectIcon } from "@/components/records/ObjectIcon";
import { ConvertLeadModal } from "./ConvertLeadModal";

export function RecordHeader({ objectKey, record, fields, users }: {
  objectKey: CrmObject; record: Record<string, unknown> & { id: string; name: string }; fields: FieldDef[]; users: UserOption[];
}) {
  const obj = OBJECTS[objectKey];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [converting, setConverting] = useState(false);
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const converted = objectKey === "lead" && record.status === "converted";

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <ObjectIcon object={objectKey} size={40} />
          <div>
            <Link href={`/${obj.slug}`} className="text-xs font-medium text-slate-500 hover:text-brand-700">{obj.label}</Link>
            <h1 className="text-xl font-semibold leading-tight">{record.name || "(untitled)"}</h1>
          </div>
          {converted && <Badge tone="teal" className="ml-2">Converted</Badge>}
        </div>
        <div className="flex gap-2">
          {objectKey === "lead" && !converted && (
            <Button variant="primary" onClick={() => setConverting(true)}><ArrowRightLeft size={14} />Convert</Button>
          )}
          <Button
            disabled={pending}
            onClick={() => {
              if (!confirm(`Delete this ${obj.label.toLowerCase()}? Related activity will be removed too.`)) return;
              start(async () => {
                const r = await deleteRecordsAction(objectKey, [record.id]);
                if (r.ok) router.push(`/${obj.slug}`);
                else alert(r.error);
              });
            }}
          ><Trash2 size={14} />Delete</Button>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
        {obj.highlights.map((k) => {
          const f = byKey.get(k);
          if (!f) return null;
          return (
            <div key={k} className="min-w-0">
              <dt className="text-[11.5px] text-slate-500">{f.label}</dt>
              <dd className="truncate text-[13.5px] font-medium"><FieldValue field={f} row={record} users={users} /></dd>
            </div>
          );
        })}
      </dl>
      {converted && (
        <p className="mt-3 rounded-md bg-teal-50 px-3 py-2 text-[13px] text-teal-800">
          This lead was converted. See the{" "}
          {Boolean(record.convertedAccountId) && <Link className="font-medium underline" href={`/accounts/${record.convertedAccountId}`}>account</Link>}
          {Boolean(record.convertedContactId) && <>, <Link className="font-medium underline" href={`/contacts/${record.convertedContactId}`}>contact</Link></>}
          {Boolean(record.convertedOpportunityId) && <> and <Link className="font-medium underline" href={`/opportunities/${record.convertedOpportunityId}`}>opportunity</Link></>}.
        </p>
      )}
      {objectKey === "lead" && <ConvertLeadModal open={converting} onClose={() => setConverting(false)} lead={record} />}
    </div>
  );
}
