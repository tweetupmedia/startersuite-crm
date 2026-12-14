"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { CrmObject } from "@/db/schema";
import { OBJECTS, type FieldDef } from "@/lib/objects";
import { createRecordAction } from "@/app/actions";
import { Button, ErrorText, Label, Modal } from "@/components/ui";
import { FieldInput } from "./FieldInput";
import type { UserOption } from "./FieldValue";

/** Create-record modal generated from object metadata (native + custom fields). */
export function NewRecordModal({ object, fields, users, open, onClose, preset = {}, presetLabels = {}, onCreated }: {
  object: CrmObject; fields: FieldDef[]; users: UserOption[]; open: boolean; onClose: () => void;
  preset?: Record<string, unknown>; presetLabels?: Record<string, string>; onCreated?: (id: string) => void;
}) {
  const obj = OBJECTS[object];
  const router = useRouter();
  const [values, setValues] = useState<Record<string, unknown>>(preset);
  const [labels, setLabels] = useState<Record<string, string | null>>(presetLabels);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const editable = fields.filter((f) => !f.readOnly && !f.hideInForm && f.col !== "__name");
  const groups = [...new Set(editable.map((f) => f.group ?? "Details"))];

  const submit = () => start(async () => {
    setError(null);
    const res = await createRecordAction(object, values);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      setError(res.error);
      return;
    }
    onClose();
    setValues(preset);
    setErrors({});
    if (onCreated) onCreated(res.id);
    else router.push(`/${obj.slug}/${res.id}`);
    router.refresh();
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`New ${obj.label}`}
      width="max-w-2xl"
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={submit} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      </>}
    >
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-5">
        {error && <div className="rounded-md bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{error}</div>}
        {groups.map((g) => (
          <fieldset key={g}>
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{g}</legend>
            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              {editable.filter((f) => (f.group ?? "Details") === g).map((f) => (
                <div key={f.key} className={f.type === "textarea" ? "col-span-2" : undefined}>
                  {f.type !== "boolean" && <Label htmlFor={`new-${f.key}`} required={f.required}>{f.label}</Label>}
                  <FieldInput
                    id={`new-${f.key}`}
                    field={f}
                    value={values[f.key]}
                    label={labels[f.key]}
                    users={users}
                    onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
                    onLabel={(l) => setLabels((s) => ({ ...s, [f.key]: l }))}
                  />
                  <ErrorText>{errors[f.key]}</ErrorText>
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
