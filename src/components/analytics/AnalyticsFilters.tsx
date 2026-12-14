"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RANGES } from "@/lib/data/ranges";
import { Select } from "@/components/ui";
import { cn } from "@/lib/cn";

export function AnalyticsFilters({ range, owner, users }: { range: string; owner: string; users: { id: string; name: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v); else next.delete(k);
    router.push(`${pathname}?${next.toString()}`);
  };
  return (
    <div className="flex items-center gap-2">
      <div className="flex rounded-md border border-slate-300 bg-white p-0.5 shadow-sm">
        {RANGES.map((r) => (
          <button key={r.key} onClick={() => set("range", r.key)}
            className={cn("rounded px-2.5 py-1 text-xs font-medium", range === r.key ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100")}>{r.label}</button>
        ))}
      </div>
      <Select className="w-44" value={owner} onChange={(e) => set("owner", e.target.value)}>
        <option value="">All reps</option>
        {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </Select>
    </div>
  );
}
