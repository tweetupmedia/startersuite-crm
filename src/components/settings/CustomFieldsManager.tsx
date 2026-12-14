"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { createCustomFieldAction, deleteCustomFieldAction } from "@/app/actions";
import { Badge, Button, Card, Input, Label, Select } from "@/components/ui";

type Def = { id: string; objectType: string; key: string; label: string; dataType: string; options: string[]; isRequired: boolean; helpText: string | null };
const TYPES = ["text", "textarea", "number", "currency", "percent", "date", "boolean", "picklist", "url", "email"];

export function CustomFieldsManager({ isAdmin, objects, defs }: { isAdmin: boolean; objects: { key: string; label: string }[]; defs: Def[] }) {
  const router = useRouter();
  const [objectType, setObjectType] = useState(objects[0].key);
  const [label, setLabel] = useState("");
  const [dataType, setDataType] = useState("text");
  const [options, setOptions] = useState("");
  const [required, setRequired] = useState(false);
  const [helpText, setHelpText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const create = () => start(async () => {
    const r = await createCustomFieldAction({ objectType, label, dataType, options: options.split(","), isRequired: required, helpText });
    if (!r.ok) return setError(r.error);
    setLabel(""); setOptions(""); setHelpText(""); setRequired(false); setError(null);
    router.refresh();
  });

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[360px_1fr]">
      <Card title="New custom field">
        {!isAdmin ? <p className="text-[13px] text-slate-500">Only admins can add custom fields. Switch to an admin user from the top-right menu.</p> : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); create(); }}>
            <div><Label>Object</Label><Select value={objectType} onChange={(e) => setObjectType(e.target.value)}>{objects.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</Select></div>
            <div><Label required>Label</Label><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Funding Stage" /></div>
            <div><Label>Type</Label><Select value={dataType} onChange={(e) => setDataType(e.target.value)}>{TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</Select></div>
            {dataType === "picklist" && <div><Label required>Options (comma separated)</Label><Input value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Seed, Series A, Series B" /></div>}
            <div><Label>Help text</Label><Input value={helpText} onChange={(e) => setHelpText(e.target.value)} /></div>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand-600" checked={required} onChange={(e) => setRequired(e.target.checked)} />Required on new records</label>
            {error && <p className="text-xs text-rose-600">{error}</p>}
            <Button variant="primary" type="submit" disabled={pending}>Add field</Button>
          </form>
        )}
      </Card>
      <div className="space-y-4">
        {objects.map((o) => {
          const list = defs.filter((d) => d.objectType === o.key);
          if (!list.length) return null;
          return (
            <Card key={o.key} title={o.label} bodyClassName="p-0">
              <table className="w-full text-[13px]">
                <thead><tr className="border-b border-slate-100 text-left text-xs text-slate-500"><th className="px-4 py-2 font-medium">Label</th><th className="font-medium">API name</th><th className="font-medium">Type</th><th /></tr></thead>
                <tbody>
                  {list.map((d) => (
                    <tr key={d.id} className="border-b border-slate-50">
                      <td className="px-4 py-2 font-medium">{d.label}{d.isRequired && <span className="text-rose-600"> *</span>}{d.helpText && <p className="text-xs font-normal text-slate-500">{d.helpText}</p>}</td>
                      <td><code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">custom_fields.{d.key}</code></td>
                      <td><Badge>{d.dataType}</Badge>{d.options.length > 0 && <span className="ml-2 text-xs text-slate-500">{d.options.join(", ")}</span>}</td>
                      <td className="pr-3 text-right">
                        {isAdmin && <button className="text-slate-400 hover:text-rose-600" aria-label="Delete field" disabled={pending}
                          onClick={() => confirm(`Delete "${d.label}"? Its values are removed from every ${o.label.toLowerCase()}.`) && start(async () => { await deleteCustomFieldAction(d.id); router.refresh(); })}><Trash2 size={14} /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
