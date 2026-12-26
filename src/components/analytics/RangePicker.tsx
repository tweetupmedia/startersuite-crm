"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RANGES } from "@/lib/data/ranges";
import { cn } from "@/lib/cn";

export function RangePicker({ range }: { range: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <div className="flex rounded-md border border-slate-300 bg-white p-0.5 shadow-sm">
      {RANGES.map((r) => (
        <button key={r.key} onClick={() => {
          const next = new URLSearchParams(params.toString());
          next.set("range", r.key);
          router.push(`${pathname}?${next.toString()}`);
        }}
          className={cn("rounded px-2.5 py-1 text-xs font-medium", range === r.key ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100")}>{r.label}</button>
      ))}
    </div>
  );
}
