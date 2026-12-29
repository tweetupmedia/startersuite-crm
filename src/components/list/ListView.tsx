"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable, type RowSelectionState } from "@tanstack/react-table";
import {
  ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Columns3, Filter, Pin, Plus, Search, Trash2, Upload, UserRound, X, RotateCcw, Save, Megaphone, LayoutGrid,
} from "lucide-react";
import type { CrmObject, ViewFilter, ViewSort } from "@/db/schema";
import { OBJECTS, type FieldDef } from "@/lib/objects";
import { describeFilter, encodeFilters } from "@/lib/filters";
import { addToCampaignAction, bulkUpdateAction, deleteRecordsAction, deleteViewAction } from "@/app/actions";
import { Button, EmptyState, Select } from "@/components/ui";
import { FieldValue, type UserOption } from "@/components/records/FieldValue";
import { NewRecordModal } from "@/components/records/NewRecordModal";
import { ObjectIcon } from "@/components/records/ObjectIcon";
import { FilterDrawer } from "./FilterDrawer";
import { ColumnsPopover } from "./ColumnsPopover";
import { SaveViewModal } from "./SaveViewModal";
import { ImportCsvModal } from "./ImportCsvModal";
import { cn } from "@/lib/cn";

export type ViewSummary = {
  id: string; name: string; builtin: boolean; pinned: boolean; visibility: "personal" | "shared";
  filters: ViewFilter[]; logic: "and" | "or"; columns: string[]; sort: ViewSort; canEdit: boolean;
};

type Row = Record<string, unknown> & { id: string; name: string };

export function ListView(props: {
  objectKey: CrmObject; fields: FieldDef[]; users: UserOption[]; views: ViewSummary[]; current: ViewSummary; modified: boolean;
  rows: Row[]; total: number; page: number; pageSize: number; q: string; error: string | null;
  /** Leads and contacts can be added to campaigns. */
  campaigns?: { id: string; name: string }[];
  addTo?: string | null;
  boardHref?: string;
}) {
  const { objectKey, fields, users, views, current, rows, total, page, pageSize } = props;
  const obj = OBJECTS[objectKey];
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [search, setSearch] = useState(props.q);
  const [showFilters, setShowFilters] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [saveMode, setSaveMode] = useState<"new" | "update" | null>(null);
  const [viewMenu, setViewMenu] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const byKey = useMemo(() => new Map(fields.map((f) => [f.key, f])), [fields]);

  const navigate = (patch: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete("page");
    setSelection({});
    start(() => router.push(`${pathname}?${next.toString()}`));
  };

  // Debounced inline search.
  useEffect(() => {
    if (search === props.q) return;
    const t = setTimeout(() => navigate({ q: search }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const setFilters = (filters: ViewFilter[], logic: "and" | "or") => navigate({ f: encodeFilters(filters), logic });
  const sortState = current.sort?.field ? current.sort : obj.defaultSort;

  const columnHelper = createColumnHelper<Row>();
  const columns = useMemo(() => {
    const cols = [
      columnHelper.display({
        id: "_select",
        header: ({ table }) => (
          <input type="checkbox" aria-label="Select all" className="h-3.5 w-3.5 accent-brand-600"
            checked={table.getIsAllRowsSelected()} ref={(el) => { if (el) el.indeterminate = table.getIsSomeRowsSelected(); }}
            onChange={table.getToggleAllRowsSelectedHandler()} />
        ),
        cell: ({ row }) => (
          <input type="checkbox" aria-label="Select row" className="h-3.5 w-3.5 accent-brand-600"
            checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />
        ),
        size: 36,
      }),
    ];
    const keys = current.columns.includes("name") ? current.columns : ["name", ...current.columns];
    for (const key of keys) {
      const field = byKey.get(key);
      if (!field) continue;
      cols.push(columnHelper.accessor((r) => r[key], {
        id: key,
        header: field.label,
        cell: ({ row }) =>
          key === "name" ? (
            <Link href={`/${obj.slug}/${row.original.id}`} className="font-medium text-brand-700 hover:underline">
              {row.original.name || "(untitled)"}
            </Link>
          ) : (
            <FieldValue field={field} row={row.original} users={users} />
          ),
      }) as never);
    }
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.columns, byKey, obj.slug, users]);

  const table = useReactTable({
    data: rows,
    columns,
    getRowId: (r) => r.id,
    state: { rowSelection: selection },
    onRowSelectionChange: setSelection,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
  });

  const selectedIds = Object.keys(selection).filter((k) => selection[k]);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const pinned = views.filter((v) => v.pinned);
  const others = views.filter((v) => !v.pinned);
  const hasOwner = obj.fields.some((f) => f.key === "ownerId");

  const canCampaign = !!props.campaigns;
  const addToCampaign = props.campaigns?.find((c) => c.id === props.addTo) ?? null;
  const addToCampaignWith = (campaign: { id: string; name: string }, target: Parameters<typeof addToCampaignAction>[2]) =>
    start(async () => {
      const r = await addToCampaignAction(objectKey, campaign.id, target);
      setNotice(r.ok
        ? `Added ${r.added.toLocaleString()} to ${campaign.name}. People already in it were skipped.${r.unsubscribed ? ` Unsubscribed and not added: ${r.unsubscribed.toLocaleString()}.` : ""}`
        : r.error);
      setSelection({});
      router.refresh();
    });
  const addAllMatching = (campaign: { id: string; name: string }) =>
    addToCampaignWith(campaign, { filters: current.filters, logic: current.logic, q: props.q });
  const addSelected = (campaign: { id: string; name: string }) => addToCampaignWith(campaign, { ids: selectedIds });

  const bulk = (fn: () => Promise<{ ok: boolean; error?: string; count?: number }>, done: string) =>
    start(async () => {
      const r = await fn();
      setNotice(r.ok ? done : r.error ?? "Something went wrong");
      setSelection({});
      router.refresh();
    });

  return (
    <div className="flex h-full flex-col gap-3 p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ObjectIcon object={objectKey} size={36} />
          <div>
            <p className="text-xs font-medium text-slate-500">{obj.plural}</p>
            <div className="relative">
              <button onClick={() => setViewMenu((v) => !v)} className="flex items-center gap-1 text-lg font-semibold leading-tight hover:text-brand-700">
                {current.name}
                {props.modified && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-800">Modified</span>}
                <ChevronDown size={16} />
              </button>
              {viewMenu && (
                <div className="absolute left-0 top-8 z-40 w-72 rounded-lg border border-slate-200 bg-white p-1 shadow-xl" onMouseLeave={() => setViewMenu(false)}>
                  <ViewGroup title="Pinned views" views={pinned} current={current.id} onPick={(id) => { setViewMenu(false); start(() => router.push(`${pathname}?view=${id}`)); }} />
                  {others.length > 0 && <ViewGroup title="Other views" views={others} current={current.id} onPick={(id) => { setViewMenu(false); start(() => router.push(`${pathname}?view=${id}`)); }} />}
                </div>
              )}
            </div>
          </div>
          <span className="ml-2 self-end pb-0.5 text-xs text-slate-500 tabular">
            {total.toLocaleString()} {total === 1 ? "item" : "items"} · sorted by {byKey.get(sortState.field ?? "")?.label ?? sortState.field}
            {pending && " · loading…"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {props.modified && (
            <>
              <Button size="sm" variant="ghost" onClick={() => start(() => router.push(`${pathname}?view=${current.id}`))}><RotateCcw size={13} />Reset</Button>
              {!current.builtin && current.canEdit && <Button size="sm" onClick={() => setSaveMode("update")}><Save size={13} />Save</Button>}
              <Button size="sm" onClick={() => setSaveMode("new")}>Save as new view</Button>
            </>
          )}
          {!props.modified && !current.builtin && current.canEdit && (
            <Button size="sm" variant="ghost" onClick={() => {
              if (!confirm(`Delete the view "${current.name}"?`)) return;
              start(async () => { await deleteViewAction(objectKey, current.id); router.push(pathname); });
            }}><Trash2 size={13} />Delete view</Button>
          )}
          {props.boardHref && <Link href={props.boardHref} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-[13px] font-medium text-slate-700 shadow-sm hover:bg-slate-50"><LayoutGrid size={14} />Board</Link>}
          <Button onClick={() => setShowImport(true)}><Upload size={14} />Import</Button>
          <Button variant="primary" onClick={() => setShowNew(true)}><Plus size={14} />New</Button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-72">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Search this list…`}
            className="h-8 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-[13px] shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />
        </div>
        <Button onClick={() => setShowFilters(true)} className={cn(current.filters.length && "border-brand-300 bg-brand-50 text-brand-700")}>
          <Filter size={14} />Filters{current.filters.length > 0 && ` (${current.filters.length})`}
        </Button>
        <ColumnsPopover fields={fields} selected={current.columns} onChange={(cols) => navigate({ cols: cols.join(",") }, true)} />
        <div className="flex flex-wrap items-center gap-1.5">
          {current.filters.map((f, i) => (
            <span key={i} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pl-2.5 pr-1 text-xs text-slate-700">
              {describeFilter(byKey.get(f.field), f)}
              <button aria-label="Remove filter" className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                onClick={() => setFilters(current.filters.filter((_, j) => j !== i), current.logic)}><X size={12} /></button>
            </span>
          ))}
          {current.filters.length > 1 && <span className="text-[11px] uppercase text-slate-400">match {current.logic === "and" ? "all" : "any"}</span>}
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between rounded-md bg-slate-800 px-3 py-2 text-[13px] text-white">
          {notice}<button onClick={() => setNotice(null)}><X size={14} /></button>
        </div>
      )}
      {props.error && <div className="rounded-md bg-rose-50 px-3 py-2 text-[13px] text-rose-700">Filter problem: {props.error}</div>}

      {addToCampaign && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-pink-200 bg-pink-50 px-3 py-1.5 text-[13px] text-pink-900">
          <Megaphone size={14} />
          <span>Adding {obj.plural.toLowerCase()} to <Link href={`/campaigns/${addToCampaign.id}`} className="font-medium underline">{addToCampaign.name}</Link>. Filter this list, then select rows or add everyone in the view.</span>
          <Button size="sm" disabled={pending || total === 0} onClick={() => addAllMatching(addToCampaign)}>Add all {total.toLocaleString()}</Button>
          <button className="ml-auto text-xs underline" onClick={() => navigate({ addTo: null }, true)}>Done</button>
        </div>
      )}

      {/* Bulk actions */}
      {selectedIds.length > 0 && (
        <div className="flex items-center gap-3 rounded-md border border-brand-200 bg-brand-50 px-3 py-1.5 text-[13px]">
          <span className="font-medium text-brand-800">{selectedIds.length} selected</span>
          {hasOwner && (
            <label className="flex items-center gap-1.5">
              <UserRound size={14} className="text-brand-700" />
              <Select className="h-7 w-44" defaultValue="" onChange={(e) => {
                const id = e.target.value;
                if (id) bulk(() => bulkUpdateAction(objectKey, selectedIds, { ownerId: id }), `Owner changed on ${selectedIds.length} records.`);
              }}>
                <option value="">Change owner…</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </Select>
            </label>
          )}
          {canCampaign && (addToCampaign ? (
            <Button size="sm" variant="primary" disabled={pending} onClick={() => addSelected(addToCampaign)}><Megaphone size={13} />Add to {addToCampaign.name}</Button>
          ) : (
            <label className="flex items-center gap-1.5">
              <Megaphone size={14} className="text-brand-700" />
              <Select className="h-7 w-52" value="" onChange={(e) => {
                const c = props.campaigns!.find((x) => x.id === e.target.value);
                if (c) addSelected(c);
              }}>
                <option value="">Add to campaign…</option>
                {props.campaigns!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </label>
          ))}
          <Button size="sm" variant="danger" onClick={() => {
            if (confirm(`Delete ${selectedIds.length} ${obj.plural.toLowerCase()}? This cannot be undone.`))
              bulk(() => deleteRecordsAction(objectKey, selectedIds), `Deleted ${selectedIds.length} records.`);
          }}><Trash2 size={13} />Delete</Button>
          <button className="ml-auto text-xs text-brand-700 hover:underline" onClick={() => setSelection({})}>Clear selection</button>
        </div>
      )}

      {/* Table */}
      <div className={cn("min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white scrollbar-thin", pending && "opacity-70")}>
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 z-10 bg-slate-50">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const sortable = h.id !== "_select";
                  const active = sortState.field === h.id;
                  return (
                    <th key={h.id} style={h.id === "_select" ? { width: 36 } : undefined}
                      className="whitespace-nowrap border-b border-slate-200 px-3 py-2 text-left text-xs font-semibold text-slate-600">
                      {sortable ? (
                        <button className={cn("inline-flex items-center gap-1 hover:text-slate-900", active && "text-brand-700")}
                          onClick={() => navigate({ sort: h.id, dir: active && sortState.dir === "asc" ? "desc" : "asc" }, true)}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {active && (sortState.dir === "desc" ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((r) => (
              <tr key={r.id} className={cn("border-b border-slate-100 hover:bg-slate-50", r.getIsSelected() && "bg-brand-50/60")}>
                {r.getVisibleCells().map((c) => (
                  <td key={c.id} className="max-w-72 truncate px-3 py-2">{flexRender(c.column.columnDef.cell, c.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <EmptyState icon={<ObjectIcon object={objectKey} size={40} muted />} title={`No ${obj.plural.toLowerCase()} match this view`}>
            Try removing a filter, or create a new {obj.label.toLowerCase()}.
          </EmptyState>
        )}
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span className="tabular">
          {total === 0 ? "0" : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)}`} of {total.toLocaleString()}
        </span>
        <div className="flex items-center gap-2">
          <Select className="h-7 w-24" value={String(pageSize)} onChange={(e) => navigate({ size: e.target.value })}>
            {[25, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
          </Select>
          <Button size="sm" disabled={page <= 1} onClick={() => navigate({ page: String(page - 1) }, true)}><ChevronLeft size={14} /></Button>
          <span className="tabular">Page {page} of {pages}</span>
          <Button size="sm" disabled={page >= pages} onClick={() => navigate({ page: String(page + 1) }, true)}><ChevronRight size={14} /></Button>
        </div>
      </div>

      <FilterDrawer open={showFilters} onClose={() => setShowFilters(false)} fields={fields} filters={current.filters} logic={current.logic}
        onApply={(f, l) => { setShowFilters(false); setFilters(f, l); }} />
      <NewRecordModal object={objectKey} fields={fields} users={users} open={showNew} onClose={() => setShowNew(false)} />
      <ImportCsvModal object={objectKey} fields={fields} open={showImport} onClose={() => setShowImport(false)} />
      {saveMode && (
        <SaveViewModal
          mode={saveMode}
          objectKey={objectKey}
          view={current}
          onClose={() => setSaveMode(null)}
          onSaved={(id) => { setSaveMode(null); router.push(`${pathname}?view=${id}`); router.refresh(); }}
        />
      )}
    </div>
  );
}

function ViewGroup({ title, views, current, onPick }: { title: string; views: ViewSummary[]; current: string; onPick: (id: string) => void }) {
  return (
    <div className="py-1">
      <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{title}</p>
      {views.map((v) => (
        <button key={v.id} onClick={() => onPick(v.id)}
          className={cn("flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-slate-50", v.id === current && "bg-brand-50 font-medium text-brand-800")}>
          <span className="flex items-center gap-1.5">{v.pinned && !v.builtin && <Pin size={11} className="text-slate-400" />}{v.name}</span>
          {!v.builtin && <span className="text-[10.5px] capitalize text-slate-400">{v.visibility}</span>}
        </button>
      ))}
    </div>
  );
}
