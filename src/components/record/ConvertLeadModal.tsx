"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { convertLeadAction, existingContactAction } from "@/app/actions";
import { Button, Input, Label, Modal } from "@/components/ui";
import { ReferencePicker } from "@/components/records/ReferencePicker";

/** Converts a lead into an Account + Contact + (optional) Opportunity in one transaction. */
export function ConvertLeadModal({ open, onClose, lead }: { open: boolean; onClose: () => void; lead: Record<string, unknown> & { id: string } }) {
  const router = useRouter();
  const [accountMode, setAccountMode] = useState<"new" | "existing">("new");
  const [existing, setExisting] = useState<{ id: string | null; label: string | null }>({ id: null, label: null });
  const [createOpp, setCreateOpp] = useState(true);
  const [oppName, setOppName] = useState(`${lead.company ?? ""} - New Business`);
  const [amount, setAmount] = useState("");
  const [closeDate, setCloseDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [contact, setContact] = useState<Awaited<ReturnType<typeof existingContactAction>>>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Someone we already know: convert into that contact, and default to their account.
  useEffect(() => {
    if (!open) return;
    let live = true;
    existingContactAction(lead.id).then((c) => {
      if (!live) return;
      setContact(c);
      if (c?.accountId) {
        setAccountMode("existing");
        setExisting({ id: c.accountId, label: c.accountName });
      }
    }).catch(() => {});
    return () => { live = false; };
  }, [open, lead.id]);

  const convert = () => start(async () => {
    if (accountMode === "existing" && !existing.id) return setError("Choose an account.");
    const res = await convertLeadAction(lead.id, {
      existingAccountId: accountMode === "existing" ? existing.id : null,
      createOpportunity: createOpp, opportunityName: oppName, amount: amount ? Number(amount) : null, closeDate,
    });
    if (!res.ok) return setError(res.error);
    onClose();
    router.push(res.opportunityId ? `/opportunities/${res.opportunityId}` : `/contacts/${res.contactId}`);
  });

  return (
    <Modal open={open} onClose={onClose} title="Convert lead" footer={<>
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="primary" disabled={pending} onClick={convert}>{pending ? "Converting…" : "Convert"}</Button>
    </>}>
      <div className="space-y-5 text-[13px]">
        {error && <div className="rounded-md bg-rose-50 px-3 py-2 text-rose-700">{error}</div>}
        <section className="space-y-2">
          <h3 className="font-semibold">Account</h3>
          <label className="flex items-center gap-2"><input type="radio" className="accent-brand-600" checked={accountMode === "new"} onChange={() => setAccountMode("new")} />Create new account: <b>{String(lead.company ?? "")}</b></label>
          <label className="flex items-center gap-2"><input type="radio" className="accent-brand-600" checked={accountMode === "existing"} onChange={() => setAccountMode("existing")} />Attach to an existing account</label>
          {accountMode === "existing" && (
            <ReferencePicker object="account" value={existing.id} label={existing.label} onChange={(id, label) => setExisting({ id, label })} placeholder="Search accounts…" />
          )}
        </section>
        <section className="space-y-1">
          <h3 className="font-semibold">Contact</h3>
          <p className="text-slate-600">
            {contact
              ? <>{contact.name} is already a contact{contact.accountName ? ` at ${contact.accountName}` : ""} with this email. The lead will be linked to that contact.</>
              : <>A contact will be created for {String(lead.firstName ?? "")} {String(lead.lastName ?? "")}.</>}
            {" "}Logged activity moves to the new records.
          </p>
        </section>
        <section className="space-y-2">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="accent-brand-600" checked={createOpp} onChange={(e) => setCreateOpp(e.target.checked)} />Create an opportunity</label>
          {createOpp && (
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2"><Label>Opportunity name</Label><Input value={oppName} onChange={(e) => setOppName(e.target.value)} /></div>
              <div><Label>Amount</Label><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" /></div>
              <div><Label>Close date</Label><Input type="date" value={closeDate} onChange={(e) => setCloseDate(e.target.value)} /></div>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
