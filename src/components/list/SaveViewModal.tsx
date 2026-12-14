"use client";

import { useState, useTransition } from "react";
import type { CrmObject } from "@/db/schema";
import { saveViewAction } from "@/app/actions";
import { Button, ErrorText, Input, Label, Modal } from "@/components/ui";
import type { ViewSummary } from "./ListView";

export function SaveViewModal({ mode, objectKey, view, onClose, onSaved }: {
  mode: "new" | "update"; objectKey: CrmObject; view: ViewSummary; onClose: () => void; onSaved: (id: string) => void;
}) {
  const [name, setName] = useState(mode === "update" ? view.name : "");
  const [visibility, setVisibility] = useState<"personal" | "shared">(mode === "update" ? view.visibility : "personal");
  const [pinned, setPinned] = useState(mode === "update" ? view.pinned : true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () => start(async () => {
    const res = await saveViewAction({
      id: mode === "update" ? view.id : undefined, objectKey, name, visibility,
      filters: view.filters, logic: view.logic, columns: view.columns, sort: view.sort, pinned,
    });
    if (res.ok) onSaved(res.id);
    else setError(res.error);
  });

  return (
    <Modal open onClose={onClose} title={mode === "update" ? "Save view" : "Save as new view"} width="max-w-md"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={pending} onClick={save}>Save</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div>
          <Label required>View name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Enterprise deals closing soon" />
        </div>
        <div>
          <Label>Who can see this view?</Label>
          <div className="space-y-1.5 text-[13px]">
            <label className="flex items-center gap-2"><input type="radio" className="accent-brand-600" checked={visibility === "personal"} onChange={() => setVisibility("personal")} />Only me</label>
            <label className="flex items-center gap-2"><input type="radio" className="accent-brand-600" checked={visibility === "shared"} onChange={() => setVisibility("shared")} />Everyone in my organization</label>
          </div>
        </div>
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-brand-600" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />Pin to the top of the view list</label>
        <ErrorText>{error}</ErrorText>
      </form>
    </Modal>
  );
}
