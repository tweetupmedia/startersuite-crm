"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import type { CrmObject } from "@/db/schema";
import type { FieldDef } from "@/lib/objects";
import { updateRecordAction } from "@/app/actions";
import { Button, Select } from "@/components/ui";
import { cn } from "@/lib/cn";

/** Stage path: click a step, then confirm to move the record. Closing outcomes are picked separately. */
export function PathBar({ objectKey, recordId, field, value, closedValues }: {
  objectKey: CrmObject; recordId: string; field: FieldDef; value: string; closedValues: string[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(value);
  const [closing, setClosing] = useState(closedValues[0] ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const options = field.options ?? [];
  const steps = options.filter((o) => !closedValues.includes(o.value));
  const isClosed = closedValues.includes(value);
  const currentIndex = isClosed ? steps.length : steps.findIndex((s) => s.value === value);
  const closedOption = options.find((o) => o.value === value);

  const save = (v: string) => start(async () => {
    setError(null);
    const r = await updateRecordAction(objectKey, recordId, { [field.key]: v });
    if (!r.ok) setError(r.error);
    router.refresh();
  });

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-3">
        <ol className="flex flex-1 overflow-hidden rounded-md">
          {steps.map((s, i) => {
            const done = i < currentIndex;
            const current = i === currentIndex;
            const isSel = selected === s.value && selected !== value;
            return (
              <li key={s.value} className="flex-1">
                <button
                  onClick={() => setSelected(s.value)}
                  style={{ clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%)" }}
                  className={cn(
                    "-ml-1 flex h-8 w-full items-center justify-center gap-1 px-4 text-[12.5px] font-medium transition-colors",
                    done && "bg-teal-600 text-white hover:bg-teal-700",
                    current && "bg-brand-700 text-white",
                    !done && !current && "bg-slate-100 text-slate-600 hover:bg-slate-200",
                    isSel && "ring-2 ring-inset ring-brand-400 bg-brand-100 text-brand-800",
                  )}
                >
                  {done && <Check size={13} />}{s.label}
                </button>
              </li>
            );
          })}
          {closedValues.length > 0 && (
            <li className="flex-1">
              <span
                style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%, 10px 50%)" }}
                className={cn("-ml-1 flex h-8 items-center justify-center px-4 text-[12.5px] font-medium",
                  isClosed ? (closedOption?.tone === "red" || closedOption?.tone === "gray" ? "bg-rose-600 text-white" : "bg-emerald-600 text-white") : "bg-slate-100 text-slate-500")}
              >
                {isClosed ? closedOption?.label : "Closed"}
              </span>
            </li>
          )}
        </ol>
        {selected !== value && !closedValues.includes(selected) ? (
          <Button variant="primary" disabled={pending} onClick={() => save(selected)}>Mark as current</Button>
        ) : closedValues.length > 0 && !isClosed ? (
          <div className="flex items-center gap-1.5">
            <Select className="w-36" value={closing} onChange={(e) => setClosing(e.target.value)}>
              {options.filter((o) => closedValues.includes(o.value)).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
            <Button variant="primary" disabled={pending} onClick={() => save(closing)}>Close</Button>
          </div>
        ) : null}
      </div>
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
