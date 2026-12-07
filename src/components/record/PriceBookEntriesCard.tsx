"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { upsertPriceBookEntryAction } from "@/app/actions";
import { Badge, Button, Card, Input, Label, Select } from "@/components/ui";
import { fmtCurrency } from "@/lib/format";

type Entry = { id: string; unitPrice: number; productId: string; productName: string; sku: string | null; priceBookId: string; priceBookName: string; isStandard: boolean; uses: number };

/** Price book entries, shown from either side of the Product ⟷ Price Book many-to-many. */
export function PriceBookEntriesCard({ mode, recordId, entries, options }: {
  mode: "book" | "product"; recordId: string; entries: Entry[]; options: { id: string; name: string }[];
}) {
  const router = useRouter();
  const path = usePathname();
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState(options[0]?.id ?? "");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () => start(async () => {
    const [book, product] = mode === "book" ? [recordId, target] : [target, recordId];
    const r = await upsertPriceBookEntryAction(book, product, Number(price), path);
    if (!r.ok) return setError(r.error);
    setAdding(false); setPrice(""); setError(null);
    router.refresh();
  });

  return (
    <Card bodyClassName="p-0" title={mode === "book" ? `Products in this price book (${entries.length})` : `Price Books (${entries.length})`}
      actions={<button onClick={() => setAdding((a) => !a)} className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-brand-700" title="Add or update a price"><Plus size={15} /></button>}>
      {adding && (
        <div className="space-y-2 border-b border-slate-100 bg-slate-50 p-3">
          <div><Label>{mode === "book" ? "Product" : "Price book"}</Label>
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>{options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></div>
          <div><Label>List price</Label><Input type="number" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <div className="flex justify-end gap-1.5"><Button size="sm" onClick={() => setAdding(false)}>Cancel</Button><Button size="sm" variant="primary" disabled={pending || price === ""} onClick={save}>Save price</Button></div>
        </div>
      )}
      <ul>
        {entries.map((e) => (
          <li key={e.id} className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-[13px] last:border-b-0">
            <div>
              {mode === "book"
                ? <Link href={`/products/${e.productId}`} className="font-medium text-brand-700 hover:underline">{e.productName}</Link>
                : <Link href={`/price-books/${e.priceBookId}`} className="font-medium text-brand-700 hover:underline">{e.priceBookName}</Link>}
              <p className="text-xs text-slate-500">{mode === "book" ? e.sku : e.isStandard ? <Badge tone="blue">Standard</Badge> : null} · used on {e.uses} line items</p>
            </div>
            <span className="font-medium tabular">{fmtCurrency(e.unitPrice)}</span>
          </li>
        ))}
        {entries.length === 0 && <li className="px-4 py-4 text-xs text-slate-500">No prices yet.</li>}
      </ul>
    </Card>
  );
}
