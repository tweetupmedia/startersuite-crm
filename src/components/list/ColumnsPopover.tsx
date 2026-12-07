"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Columns3 } from "lucide-react";
import type { FieldDef } from "@/lib/objects";
import { Button } from "@/components/ui";

/** Choose and order the visible columns of a list view. */
export function ColumnsPopover({ fields, selected, onChange }: { fields: FieldDef[]; selected: string[]; onChange: (cols: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(selected);
  const available = fields.filter((f) => f.key !== "name" && !f.hideInList && f.type !== "textarea");

  const move = (key: string, dir: -1 | 1) => setDraft((d) => {
    const i = d.indexOf(key), j = i + dir;
    if (i < 0 || j < 0 || j >= d.length) return d;
    const next = [...d];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  return (
    <div className="relative">
      <Button onClick={() => { setDraft(selected.filter((k) => k !== "name")); setOpen((o) => !o); }}><Columns3 size={14} />Columns</Button>
      {open && (
        <div className="absolute left-0 top-9 z-40 w-72 rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="max-h-80 overflow-y-auto p-2 scrollbar-thin">
            {[...draft.map((k) => available.find((f) => f.key === k)!).filter(Boolean), ...available.filter((f) => !draft.includes(f.key))].map((f) => {
              const on = draft.includes(f.key);
              return (
                <div key={f.key} className="flex items-center justify-between rounded px-2 py-1 hover:bg-slate-50">
                  <label className="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" className="accent-brand-600" checked={on}
                      onChange={(e) => setDraft((d) => (e.target.checked ? [...d, f.key] : d.filter((k) => k !== f.key)))} />
                    {f.label}{f.custom && <span className="text-[10.5px] text-slate-400">custom</span>}
                  </label>
                  {on && (
                    <span className="flex gap-0.5 text-slate-400">
                      <button onClick={() => move(f.key, -1)} className="hover:text-slate-700" aria-label="Move up"><ArrowUp size={13} /></button>
                      <button onClick={() => move(f.key, 1)} className="hover:text-slate-700" aria-label="Move down"><ArrowDown size={13} /></button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 p-2">
            <Button size="sm" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" variant="primary" onClick={() => { setOpen(false); onChange(draft); }}>Apply</Button>
          </div>
        </div>
      )}
    </div>
  );
}
