"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { AlertCircle, List, Search } from "lucide-react";
import type { Option } from "@/lib/objects";
import type { BoardCard } from "@/lib/data/boards";
import { moveCardAction } from "@/app/actions";
import { Avatar, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtCurrency, fmtDate, fmtRelative } from "@/lib/format";

const TOP: Record<string, string> = {
  gray: "border-t-slate-400", blue: "border-t-sky-500", violet: "border-t-brand-500", amber: "border-t-amber-500",
  green: "border-t-emerald-500", red: "border-t-rose-500", teal: "border-t-teal-500",
};

/**
 * Kanban board. Drag a card to another column to change its stage or status;
 * the server action goes through the same validation and triggers as editing
 * the field on the record page.
 */
export function Board({ kind, title, columns, cards, users, ownerId, q, showClosed, listHref, closedColumns, blockedColumns = [] }: {
  kind: "opportunity" | "lead";
  title: string;
  columns: Option[];
  cards: BoardCard[];
  users: { id: string; name: string }[];
  ownerId: string;
  q: string;
  showClosed: boolean;
  listHref: string;
  closedColumns: string[];
  blockedColumns?: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [local, setLocal] = useState(cards);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(q);
  useEffect(() => setLocal(cards), [cards]);

  const nav = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    start(() => router.push(`${pathname}?${next.toString()}`));
  };
  useEffect(() => {
    if (search === q) return;
    const t = setTimeout(() => nav({ q: search || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const move = (id: string, to: string) => {
    const card = local.find((c) => c.id === id);
    if (!card || card.column === to) return;
    if (blockedColumns.includes(to)) {
      setError(kind === "lead" ? "Open the lead and use Convert to turn it into a deal." : "That column can't be set from the board.");
      return;
    }
    const prev = local;
    setLocal(local.map((c) => (c.id === id ? { ...c, column: to } : c)));
    setError(null);
    start(async () => {
      const r = await moveCardAction(kind, id, to);
      if (!r.ok) {
        setLocal(prev);
        setError(r.error);
      }
      router.refresh();
    });
  };

  const slug = kind === "opportunity" ? "opportunities" : "leads";
  const visibleCols = columns.filter((c) => !blockedColumns.includes(c.value) || local.some((x) => x.column === c.value));
  const openCards = local.filter((c) => !closedColumns.includes(c.column));
  const openTotal = openCards.reduce((s, c) => s + (c.amount ?? 0), 0);
  const weightedTotal = openCards.reduce((s, c) => s + (c.weighted ?? 0), 0);

  return (
    <div className="flex h-full flex-col gap-3 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500">{kind === "opportunity" ? "Sales" : "Leads"}</p>
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="text-xs text-slate-500 tabular">
            {kind === "opportunity"
              ? `${openCards.length} open deals · ${fmtCurrency(openTotal)} total · ${fmtCurrency(weightedTotal)} weighted`
              : `${openCards.length} leads being worked`}
            {pending && " · saving…"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search the board…"
              className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-[13px] shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
          </div>
          <Select className="w-44" value={ownerId} onChange={(e) => nav({ owner: e.target.value || null })} aria-label="Owner">
            <option value="">Everyone</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </Select>
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={showClosed} onChange={(e) => nav({ closed: e.target.checked ? "1" : null })} />
            {kind === "opportunity" ? "All closed deals" : "All unqualified"}
          </label>
          <Link href={listHref} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-700 shadow-sm hover:bg-slate-50">
            <List size={14} />List
          </Link>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md bg-rose-50 px-3 py-2 text-[13px] text-rose-700"><AlertCircle size={14} />{error}</div>
      )}

      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2 scrollbar-thin">
        {visibleCols.map((col) => {
          const items = local.filter((c) => c.column === col.value);
          const sum = items.reduce((s, c) => s + (c.amount ?? 0), 0);
          const weighted = items.reduce((s, c) => s + (c.weighted ?? 0), 0);
          return (
            <section
              key={col.value}
              onDragOver={(e) => { e.preventDefault(); setOver(col.value); }}
              onDragLeave={() => setOver((o) => (o === col.value ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData("text/plain");
                if (id) move(id, col.value);
              }}
              className={cn(
                "flex w-[264px] shrink-0 flex-col rounded-lg border border-t-4 border-slate-200 bg-slate-50",
                TOP[col.tone ?? "gray"],
                over === col.value && dragging && "bg-brand-50 ring-2 ring-brand-300",
              )}
              aria-label={col.label}
            >
              <header className="border-b border-slate-200 px-3 py-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-[13px] font-semibold">{col.label}</h2>
                  <span className="rounded-full bg-white px-2 text-xs text-slate-600 ring-1 ring-slate-200 tabular">{items.length}</span>
                </div>
                {kind === "opportunity" && (
                  <p className="mt-0.5 text-[11.5px] text-slate-500 tabular">{fmtCurrency(sum)} · {fmtCurrency(weighted)} weighted</p>
                )}
              </header>
              <ul className="flex-1 space-y-2 overflow-y-auto p-2 scrollbar-thin">
                {items.map((c) => (
                  <li
                    key={c.id}
                    draggable
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", c.id); e.dataTransfer.effectAllowed = "move"; setDragging(c.id); }}
                    onDragEnd={() => setDragging(null)}
                    className={cn(
                      "group cursor-grab rounded-md border border-slate-200 bg-white p-2.5 shadow-[0_1px_2px_rgba(16,24,40,0.05)] hover:border-brand-300 active:cursor-grabbing",
                      dragging === c.id && "opacity-50",
                    )}
                  >
                    <Link href={`/${slug}/${c.id}`} className="block text-[13px] font-medium leading-snug text-brand-700 hover:underline">{c.title || "(no name)"}</Link>
                    {c.subtitle && <p className="truncate text-xs text-slate-600">{c.subtitle}</p>}
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                      {c.amount != null ? <span className="font-semibold tabular">{fmtCurrency(c.amount)}</span> : <span className="truncate text-slate-500">{c.tag}</span>}
                      <span className="flex items-center gap-1.5">
                        <span className={cn("tabular", c.overdue ? "font-medium text-rose-600" : "text-slate-500")}
                          title={kind === "opportunity" ? (c.overdue ? "Close date has passed" : "Close date") : c.overdue ? "New for more than 2 days" : "Created"}>
                          {kind === "opportunity" ? fmtDate(c.date) : fmtRelative(c.date)}
                        </span>
                        {c.ownerName && <Avatar name={c.ownerName} color={c.ownerColor} size={18} />}
                      </span>
                    </div>
                    {/* Keyboard and touch fallback for drag and drop. */}
                    <select aria-label={`Move ${c.title}`} value={c.column} onChange={(e) => move(c.id, e.target.value)}
                      className="mt-1.5 w-full rounded border-0 bg-slate-50 py-0.5 pl-1.5 text-[11.5px] text-slate-500 opacity-0 focus:opacity-100 focus:ring-1 focus:ring-brand-500 group-hover:opacity-100">
                      {columns.filter((o) => !blockedColumns.includes(o.value)).map((o) => <option key={o.value} value={o.value}>Move to {o.label}</option>)}
                    </select>
                    {kind === "opportunity" && c.tag && <p className="mt-1 truncate text-[11px] text-pink-700">From {c.tag}</p>}
                  </li>
                ))}
                {items.length === 0 && <li className="px-2 py-6 text-center text-xs text-slate-400">Drop here</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
