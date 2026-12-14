"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { addLineItemAction, removeLineItemAction } from "@/app/actions";
import { Button, Card, Input, Label, Select } from "@/components/ui";
import { fmtCurrency, fmtNumber } from "@/lib/format";

type Item = { id: string; productName: string; sku: string | null; quantity: number; unitPrice: number; listPrice: number | null; discountPct: number; totalPrice: number };
type Entry = { entryId: string; name: string; sku: string | null; family: string | null; unitPrice: number; priceBookName: string };

/** Products on an opportunity. The opportunity amount is a database rollup of these line items. */
export function LineItemsCard({ opportunityId, items, entries, amount }: { opportunityId: string; items: Item[]; entries: Entry[]; amount: number }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [entryId, setEntryId] = useState(entries[0]?.entryId ?? "");
  const [qty, setQty] = useState("1");
  const [discount, setDiscount] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const entry = entries.find((e) => e.entryId === entryId);

  const add = () => start(async () => {
    const r = await addLineItemAction(opportunityId, entryId, Number(qty), Number(discount));
    if (!r.ok) return setError(r.error);
    setAdding(false); setError(null); setQty("1"); setDiscount("0");
    router.refresh();
  });

  return (
    <Card bodyClassName="p-0" title={`Products (${items.length})`}
      actions={<button onClick={() => setAdding((a) => !a)} className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-brand-700" title="Add product"><Plus size={15} /></button>}>
      {adding && (
        <div className="space-y-2 border-b border-slate-100 bg-slate-50 p-3">
          {entries.length === 0 ? <p className="text-xs text-slate-500">The price book has no active products.</p> : <>
            <div>
              <Label>Product ({entries[0].priceBookName})</Label>
              <Select value={entryId} onChange={(e) => setEntryId(e.target.value)}>
                {entries.map((e) => <option key={e.entryId} value={e.entryId}>{e.name} · {fmtCurrency(e.unitPrice)}</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Quantity</Label><Input type="number" min={0.01} step="any" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
              <div><Label>Discount %</Label><Input type="number" min={0} max={100} value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
            </div>
            {entry && <p className="text-xs text-slate-600">Line total: <b className="tabular">{fmtCurrency(Number(qty) * entry.unitPrice * (1 - Number(discount) / 100))}</b></p>}
            {error && <p className="text-xs text-rose-600">{error}</p>}
            <div className="flex justify-end gap-1.5"><Button size="sm" onClick={() => setAdding(false)}>Cancel</Button><Button size="sm" variant="primary" disabled={pending} onClick={add}>Add</Button></div>
          </>}
        </div>
      )}
      {items.length === 0 ? <p className="px-4 py-4 text-xs text-slate-500">No products yet. Add products to roll up the amount automatically.</p> : (
        <table className="w-full text-xs">
          <thead><tr className="text-left text-slate-500"><th className="px-4 py-1.5 font-medium">Product</th><th className="px-2 text-right font-medium">Qty</th><th className="px-2 text-right font-medium">Price</th><th className="px-4 text-right font-medium">Total</th><th /></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="group border-t border-slate-100">
                <td className="px-4 py-2"><p className="font-medium text-slate-800">{i.productName}</p><p className="text-slate-400">{i.sku}{i.discountPct > 0 && ` · ${i.discountPct}% off`}</p></td>
                <td className="px-2 text-right tabular">{fmtNumber(i.quantity)}</td>
                <td className="px-2 text-right tabular">{fmtCurrency(i.unitPrice)}</td>
                <td className="px-4 text-right font-medium tabular">{fmtCurrency(i.totalPrice)}</td>
                <td className="pr-2">
                  <button className="text-slate-300 opacity-0 hover:text-rose-600 group-hover:opacity-100" aria-label="Remove product" disabled={pending}
                    onClick={() => start(async () => { await removeLineItemAction(opportunityId, i.id); router.refresh(); })}><Trash2 size={13} /></button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t border-slate-200 bg-slate-50"><td colSpan={3} className="px-4 py-2 font-semibold">Opportunity amount</td><td className="px-4 text-right font-semibold tabular">{fmtCurrency(amount)}</td><td /></tr></tfoot>
        </table>
      )}
    </Card>
  );
}
