"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { FieldDef } from "@/lib/objects";
import { OPERATOR_LABELS, VALUELESS_OPS, operatorsFor, type FilterOperator, type ViewFilter } from "@/lib/filters";
import { Button, Drawer, Input, Label, Select } from "@/components/ui";
import { ReferencePicker } from "@/components/records/ReferencePicker";

/** Slide-over filter builder: field → operator → value, combined with AND / OR. */
export function FilterDrawer({ open, onClose, fields, filters, logic, onApply }: {
  open: boolean; onClose: () => void; fields: FieldDef[]; filters: ViewFilter[]; logic: "and" | "or";
  onApply: (filters: ViewFilter[], logic: "and" | "or") => void;
}) {
  const [draft, setDraft] = useState<ViewFilter[]>(filters);
  const [mode, setMode] = useState(logic);
  useEffect(() => { if (open) { setDraft(filters); setMode(logic); } }, [open, filters, logic]);

  const filterable = fields.filter((f) => f.type !== "textarea");
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const update = (i: number, patch: Partial<ViewFilter>) => setDraft((d) => d.map((f, j) => (j === i ? { ...f, ...patch } : f)));

  const addFilter = () => {
    const f = filterable[0];
    setDraft((d) => [...d, { field: f.key, op: operatorsFor(f.type)[0] }]);
  };

  return (
    <Drawer open={open} onClose={onClose} title="Filters" footer={<>
      <Button onClick={() => setDraft([])}>Remove all</Button>
      <Button variant="primary" onClick={() => onApply(draft, mode)}>Apply</Button>
    </>}>
      <div className="space-y-3">
        {draft.length > 1 && (
          <div className="flex items-center gap-2 text-[13px]">
            Show records that match
            <Select className="h-7 w-24" value={mode} onChange={(e) => setMode(e.target.value as "and" | "or")}>
              <option value="and">all</option>
              <option value="or">any</option>
            </Select>
            of these filters
          </div>
        )}
        {draft.map((f, i) => {
          const field = byKey.get(f.field) ?? filterable[0];
          const ops = operatorsFor(field.type);
          return (
            <div key={i} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Filter {i + 1}</span>
                <button onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-600" aria-label="Remove filter"><Trash2 size={14} /></button>
              </div>
              <div>
                <Label>Field</Label>
                <Select value={field.key} onChange={(e) => {
                  const nf = byKey.get(e.target.value)!;
                  update(i, { field: nf.key, op: operatorsFor(nf.type)[0], value: undefined });
                }}>
                  {filterable.map((ff) => <option key={ff.key} value={ff.key}>{ff.label}{ff.custom ? " (custom)" : ""}</option>)}
                </Select>
              </div>
              <div>
                <Label>Operator</Label>
                <Select value={f.op} onChange={(e) => update(i, { op: e.target.value as FilterOperator, value: e.target.value === "in" ? [] : undefined })}>
                  {ops.map((op) => <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>)}
                </Select>
              </div>
              {!VALUELESS_OPS.includes(f.op) && (
                <div>
                  <Label>Value</Label>
                  <FilterValue field={field} filter={f} onChange={(value) => update(i, { value })} />
                </div>
              )}
            </div>
          );
        })}
        <Button onClick={addFilter} className="w-full"><Plus size={14} />Add filter</Button>
      </div>
    </Drawer>
  );
}

function FilterValue({ field, filter, onChange }: { field: FieldDef; filter: ViewFilter; onChange: (v: ViewFilter["value"]) => void }) {
  const v = filter.value;
  if (filter.op === "within_days") {
    return <Input type="number" min={1} value={String(v ?? "")} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} placeholder="e.g. 30" />;
  }
  if (field.type === "picklist" && filter.op === "in") {
    const selected = new Set(Array.isArray(v) ? v : []);
    return (
      <div className="flex flex-wrap gap-1.5">
        {field.options?.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs">
            <input type="checkbox" className="accent-brand-600" checked={selected.has(o.value)}
              onChange={(e) => {
                const next = new Set(selected);
                if (e.target.checked) next.add(o.value); else next.delete(o.value);
                onChange([...next]);
              }} />
            {o.label}
          </label>
        ))}
      </div>
    );
  }
  if (field.type === "picklist") {
    return (
      <Select value={String(v ?? "")} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </Select>
    );
  }
  if (field.type === "boolean") {
    return (
      <Select value={String(v ?? "true")} onChange={(e) => onChange(e.target.value === "true")}>
        <option value="true">Yes</option><option value="false">No</option>
      </Select>
    );
  }
  if (field.type === "reference") {
    return <ReferencePicker object={field.reference!} value={(v as string) || null} label={v ? "Selected record" : null} onChange={(id) => onChange(id ?? undefined)} />;
  }
  if (field.type === "date" || field.type === "datetime") {
    return <Input type="date" value={String(v ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
  if (field.type === "number" || field.type === "currency" || field.type === "percent") {
    return <Input type="number" step="any" value={String(v ?? "")} onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} />;
  }
  return <Input value={String(v ?? "")} onChange={(e) => onChange(e.target.value)} />;
}
