"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { CrmObject } from "@/db/schema";
import { lookupAction } from "@/app/actions";
import { Input } from "@/components/ui";

/** Type-ahead picker for reference fields (Account, Contact, Price Book…). */
export function ReferencePicker({ object, value, label, onChange, placeholder }: {
  object: CrmObject; value: string | null; label?: string | null; onChange: (id: string | null, label: string | null) => void; placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<{ id: string; name: string }[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!open) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => setResults(await lookupAction(object, q)), 150);
    return () => clearTimeout(timer.current);
  }, [q, open, object]);

  if (value) {
    return (
      <div className="flex h-8 items-center justify-between rounded-md border border-slate-300 bg-white px-2.5 text-[13px] shadow-sm">
        <span className="truncate text-brand-700">{label || "Selected"}</span>
        <button type="button" onClick={() => onChange(null, null)} className="text-slate-400 hover:text-slate-600" aria-label="Clear"><X size={14} /></button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Input
        value={q}
        placeholder={placeholder ?? "Search…"}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQ(e.target.value)}
      />
      {open && results.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {results.map((r) => (
            <li key={r.id}>
              <button type="button" className="w-full px-2.5 py-1.5 text-left text-[13px] hover:bg-brand-50" onMouseDown={() => { onChange(r.id, r.name); setQ(""); }}>
                {r.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
