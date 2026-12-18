import { sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/session";
import { OBJECT_LIST } from "@/lib/objects";
import { CustomFieldsManager } from "@/components/settings/CustomFieldsManager";

export const metadata = { title: "Custom Fields" };

export default async function FieldsPage() {
  const session = await getSession();
  const defs = await withTenant(session, (tx) => tx.execute<{
    id: string; object_type: string; key: string; label: string; data_type: string; options: string[]; is_required: boolean; help_text: string | null;
  }>(sql`select id, object_type, key, label, data_type, options, is_required, help_text from custom_field_definitions order by object_type, position`));
  return (
    <div className="space-y-4 p-5">
      <div>
        <p className="text-xs font-medium text-slate-500">Setup · <a href="/settings/capture" className="text-brand-700 hover:underline">Lead capture</a></p>
        <h1 className="text-lg font-semibold">Custom fields</h1>
        <p className="max-w-2xl text-xs text-slate-500">
          Add properties to any object without a schema migration. Values live in each record&apos;s <code>custom_fields</code> JSONB column and are
          type-checked by the database against these definitions. They show up in record pages, list columns, filters, forms and CSV import.
        </p>
      </div>
      <CustomFieldsManager
        isAdmin={session.role === "admin"}
        objects={OBJECT_LIST.map((o) => ({ key: o.key, label: o.label }))}
        defs={defs.map((d) => ({ id: d.id, objectType: d.object_type, key: d.key, label: d.label, dataType: d.data_type, options: d.options, isRequired: d.is_required, helpText: d.help_text }))}
      />
    </div>
  );
}
