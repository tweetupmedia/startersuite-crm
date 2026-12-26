import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/session";
import { objectBySlug, OBJECTS } from "@/lib/objects";
import { getFields, getRecord, getRelatedLists, listUsers, trackRecentlyViewed } from "@/lib/data/records";
import { getAvailableEntries, getLineItems, getPriceBookEntries, getTimeline, listOptions } from "@/lib/data/domain";
import { RecordHeader } from "@/components/record/RecordHeader";
import { PathBar } from "@/components/record/PathBar";
import { PropertiesPanel } from "@/components/record/PropertiesPanel";
import { Timeline } from "@/components/record/Timeline";
import { RelatedLists } from "@/components/record/RelatedLists";
import { LineItemsCard } from "@/components/record/LineItemsCard";
import { PriceBookEntriesCard } from "@/components/record/PriceBookEntriesCard";
import { CampaignMembersCard, MembershipsCard } from "@/components/campaign/CampaignMembersCard";
import { getCampaignMembers, getMembershipsFor } from "@/lib/data/campaigns";

type Params = Promise<{ object: string; id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { object, id } = await params;
  const obj = objectBySlug(object);
  if (!obj) return { title: "Not found" };
  const session = await getSession();
  const rec = await withTenant(session, async (tx) => getRecord(tx, obj, await getFields(tx, obj), id));
  return { title: rec ? `${rec.name} | ${obj.label}` : obj.label };
}

export default async function RecordPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { object, id } = await params;
  const sp = await searchParams;
  const memberFilter = typeof sp.members === "string" ? sp.members : null;
  const obj = objectBySlug(object);
  if (!obj) notFound();
  const session = await getSession();

  const data = await withTenant(session, async (tx) => {
    const fields = await getFields(tx, obj);
    const record = await getRecord(tx, obj, fields, id);
    if (!record) return null;
    await trackRecentlyViewed(tx, obj.key, id, session.userId);
    const [users, related, timeline] = await Promise.all([
      listUsers(tx), getRelatedLists(tx, obj, id), getTimeline(tx, obj, id),
    ]);
    const extra = {
      lineItems: obj.key === "opportunity" ? await getLineItems(tx, id) : null,
      entriesForOpp: obj.key === "opportunity" ? await getAvailableEntries(tx, id) : null,
      bookEntries: obj.key === "price_book" ? await getPriceBookEntries(tx, { priceBookId: id })
        : obj.key === "product" ? await getPriceBookEntries(tx, { productId: id }) : null,
      members: obj.key === "campaign" ? await getCampaignMembers(tx, id, { status: memberFilter ?? undefined }) : null,
      memberships: obj.key === "lead" || obj.key === "contact" ? await getMembershipsFor(tx, obj.key, id) : null,
      options: obj.key === "price_book" ? await listOptions(tx, "products") : obj.key === "product" ? await listOptions(tx, "price_books") : null,
    };
    // Related-list create forms need the child objects' fields (including custom fields).
    const relatedFields = Object.fromEntries(
      await Promise.all(related.map(async (r) => [r.object, await getFields(tx, OBJECTS[r.object])] as const)),
    );
    return { fields, record, users, related, timeline, extra, relatedFields };
  });
  if (!data) notFound();

  const { fields, record, users, related, timeline, extra, relatedFields } = data;
  const userOptions = users.map((u) => ({ id: u.id, name: u.name, color: u.color }));
  const pathField = obj.path ? fields.find((f) => f.key === obj.path!.field) : undefined;

  return (
    <div className="space-y-4 p-5">
      <RecordHeader objectKey={obj.key} record={record} fields={fields} users={userOptions} />
      {pathField && <PathBar objectKey={obj.key} recordId={record.id} field={pathField} value={record[pathField.key] as string} closedValues={obj.path!.closedValues ?? []} />}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)] xl:grid-cols-[minmax(280px,340px)_minmax(0,1fr)_minmax(280px,360px)]">
        <PropertiesPanel objectKey={obj.key} record={record} fields={fields} users={userOptions} />
        <div className="space-y-4">
          {extra.members ? (
            <CampaignMembersCard campaignId={record.id} members={extra.members.members} stats={extra.members.stats} status={memberFilter} />
          ) : obj.activityCol ? (
            <Timeline objectKey={obj.key} recordId={record.id} items={timeline} rollup={obj.key === "account"} />
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-[13px] text-slate-500">
              {obj.plural} don&apos;t have an activity timeline. Manage pricing in the panel on the right.
            </div>
          )}
        </div>
        <div className="space-y-4 lg:col-span-2 xl:col-span-1">
          {extra.lineItems && extra.entriesForOpp && (
            <LineItemsCard opportunityId={record.id} items={extra.lineItems} entries={extra.entriesForOpp} amount={Number(record.amount ?? 0)} />
          )}
          {extra.bookEntries && extra.options && (
            <PriceBookEntriesCard mode={obj.key === "price_book" ? "book" : "product"} recordId={record.id} entries={extra.bookEntries} options={extra.options} />
          )}
          {extra.memberships && <MembershipsCard memberships={extra.memberships} />}
          <RelatedLists blocks={related} parentId={record.id} parentName={record.name} users={userOptions} fieldsByObject={relatedFields} />
        </div>
      </div>
    </div>
  );
}
