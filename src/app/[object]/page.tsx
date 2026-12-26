import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import type { Metadata } from "next";
import { withTenant } from "@/db/client";
import type { ViewFilter, ViewSort } from "@/db/schema";
import { getSession } from "@/lib/session";
import { objectBySlug } from "@/lib/objects";
import { BUILTIN_VIEWS, decodeFilters } from "@/lib/filters";
import { getFields, listRecords, listUsers } from "@/lib/data/records";
import { FilterError } from "@/lib/query/compile";
import { ListView, type ViewSummary } from "@/components/list/ListView";
import { listCampaignOptions } from "@/lib/data/campaigns";

type Params = Promise<{ object: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const obj = objectBySlug((await params).object);
  return { title: obj?.plural ?? "Not found" };
}

export default async function ObjectListPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const obj = objectBySlug((await params).object);
  if (!obj) notFound();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined;
  const session = await getSession();

  return withTenant(session, async (tx) => {
    const fields = await getFields(tx, obj);
    const users = await listUsers(tx);
    const saved = await tx.execute<{
      id: string; name: string; visibility: "personal" | "shared"; owner_id: string | null; filters: ViewFilter[];
      filter_logic: "and" | "or"; columns: string[]; sort: ViewSort; is_pinned: boolean;
    }>(sql`select id, name, visibility, owner_id, filters, filter_logic, columns, sort, is_pinned
             from list_views where object_type = ${obj.key} order by is_pinned desc, name`);

    const hasOwner = obj.fields.some((f) => f.key === "ownerId");
    const views: ViewSummary[] = [
      ...BUILTIN_VIEWS.filter((v) => !v.requiresOwner || hasOwner).map((v) => ({
        id: v.key, name: v.key === "all" ? `All ${obj.plural}` : v.key === "mine" ? `My ${obj.plural}` : v.name,
        builtin: true, pinned: true, visibility: "shared" as const, filters: v.filters, logic: "and" as const, columns: [], sort: {}, canEdit: false,
      })),
      ...saved.map((v) => ({
        id: v.id, name: v.name, builtin: false, pinned: v.is_pinned, visibility: v.visibility, filters: v.filters, logic: v.filter_logic,
        columns: v.columns, sort: v.sort, canEdit: v.visibility === "shared" || v.owner_id === session.userId,
      })),
    ];
    const view = views.find((v) => v.id === one("view")) ?? views[0];

    // URL state overrides the saved definition (unsaved edits show as "modified").
    const urlFilters = decodeFilters(one("f"));
    const filters = urlFilters ?? view.filters;
    const logic = (one("logic") as "and" | "or" | undefined) ?? view.logic;
    const fieldKeys = new Set(fields.map((f) => f.key));
    const urlCols = one("cols")?.split(",").filter((c) => fieldKeys.has(c));
    const columns = urlCols?.length ? urlCols : view.columns.length ? view.columns.filter((c) => fieldKeys.has(c)) : obj.defaultColumns;
    const sort: ViewSort = one("sort") ? { field: one("sort"), dir: one("dir") === "desc" ? "desc" : "asc" } : view.sort;
    const page = Number(one("page") ?? 1) || 1;
    const pageSize = Math.min(Number(one("size") ?? 25) || 25, 100);
    const q = one("q") ?? "";

    let error: string | null = null;
    let result: Awaited<ReturnType<typeof listRecords>> = { rows: [], total: 0, page, pageSize };
    try {
      result = await listRecords(tx, obj, fields, { filters, logic, search: q, sort, page, pageSize, recentOnly: view.id === "recent" }, session.userId);
    } catch (e) {
      if (e instanceof FilterError) error = e.message;
      else throw e;
    }

    const campaigns = obj.key === "lead" || obj.key === "contact" ? await listCampaignOptions(tx) : undefined;
    const modified = urlFilters !== null || !!one("logic") || !!urlCols?.length || !!one("sort");
    return (
      <ListView
        objectKey={obj.key}
        fields={fields}
        users={users.map((u) => ({ id: u.id, name: u.name, color: u.color }))}
        views={views}
        current={{ ...view, filters, logic, columns, sort }}
        modified={modified}
        rows={result.rows}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        q={q}
        error={error}
        campaigns={campaigns}
        addTo={one("addTo") ?? null}
        boardHref={obj.key === "opportunity" ? "/pipeline" : obj.key === "lead" ? "/pipeline/leads" : undefined}
      />
    );
  });
}
