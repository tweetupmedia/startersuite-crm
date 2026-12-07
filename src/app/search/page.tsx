import Link from "next/link";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/session";
import { OBJECT_LIST } from "@/lib/objects";
import { getFields, listRecords } from "@/lib/data/records";
import { Card } from "@/components/ui";
import { FieldValue } from "@/components/records/FieldValue";
import { ObjectIcon } from "@/components/records/ObjectIcon";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim();
  const session = await getSession();
  const groups = q ? await withTenant(session, async (tx) => {
    const out = [];
    for (const obj of OBJECT_LIST) {
      const fields = await getFields(tx, obj);
      const res = await listRecords(tx, obj, fields, { filters: [], logic: "and", search: q, pageSize: 5 }, session.userId);
      if (res.total) out.push({ obj, fields, ...res });
    }
    return out;
  }) : [];
  return (
    <div className="space-y-4 p-5">
      <h1 className="text-lg font-semibold">Results for &ldquo;{q}&rdquo;</h1>
      {groups.length === 0 && <p className="text-sm text-slate-500">No records match.</p>}
      {groups.map((g) => {
        const cols = g.obj.highlights.map((k) => g.fields.find((f) => f.key === k)!).filter(Boolean);
        return (
          <Card key={g.obj.key} bodyClassName="p-0" title={<span className="flex items-center gap-2"><ObjectIcon object={g.obj.key} size={20} />{g.obj.plural} ({g.total})</span>}
            actions={<Link href={`/${g.obj.slug}?q=${encodeURIComponent(q)}`} className="text-xs font-medium text-brand-700 hover:underline">View all</Link>}>
            <table className="w-full text-[13px]">
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-b-0">
                    <td className="px-4 py-2"><Link href={`/${g.obj.slug}/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.name}</Link></td>
                    {cols.map((c) => <td key={c.key} className="px-3 py-2 text-slate-600"><FieldValue field={c} row={r} /></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        );
      })}
    </div>
  );
}
