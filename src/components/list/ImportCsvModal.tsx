"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import { FileUp } from "lucide-react";
import type { CrmObject } from "@/db/schema";
import { OBJECTS, type FieldDef } from "@/lib/objects";
import { importCsvAction } from "@/app/actions";
import { splitBatches } from "@/lib/import/batches";
import { Button, Modal, Select } from "@/components/ui";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** CSV import: parse in the browser, map columns to fields, insert row-by-row on the server. */
export function ImportCsvModal({ object, fields, open, onClose }: { object: CrmObject; fields: FieldDef[]; open: boolean; onClose: () => void }) {
  const obj = OBJECTS[object];
  const router = useRouter();
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ created: number; failed: { row: number; message: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const [pending, start] = useTransition();

  const importable = fields.filter((f) => !f.readOnly && f.col !== "__name" && f.type !== "reference");

  const reset = () => { setRows([]); setHeaders([]); setMapping({}); setResult(null); setError(null); setDone(0); };

  const onFile = (file: File) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const hs = res.meta.fields ?? [];
        setHeaders(hs);
        setRows(res.data);
        const auto: Record<string, string> = {};
        for (const h of hs) {
          const f = importable.find((x) => norm(x.label) === norm(h) || norm(x.key) === norm(h) || norm(x.col) === norm(h));
          if (f) auto[h] = f.key;
        }
        setMapping(auto);
      },
      error: (e) => setError(e.message),
    });
  };

  const run = () => start(async () => {
    const mapped = rows.map((r) => {
      const out: Record<string, string> = {};
      for (const [h, key] of Object.entries(mapping)) if (key) out[key] = r[h];
      return out;
    });
    setError(null);
    setDone(0);
    let created = 0, sent = 0, problem: string | null = null;
    const failed: { row: number; message: string }[] = [];
    for (const batch of splitBatches(mapped)) {
      try {
        const res = await importCsvAction(object, batch, sent);
        if (!res.ok) { problem = res.error; break; }
        created += res.created;
        failed.push(...res.failed);
      } catch {
        problem = "The connection was interrupted.";
        break;
      }
      sent += batch.length;
      setDone(sent);
    }
    // Rows already sent are saved, so say where it stopped rather than inviting a full retry.
    if (problem) setError(sent ? `${problem} The import stopped after row ${sent + 1} of the file; check the list before importing the rest.` : problem);
    if (!problem || sent) { setResult({ created, failed }); router.refresh(); }
  });

  const missingRequired = importable.filter((f) => f.required && !Object.values(mapping).includes(f.key));

  return (
    <Modal open={open} onClose={() => { reset(); onClose(); }} title={`Import ${obj.plural}`} width="max-w-2xl"
      footer={result ? <Button variant="primary" onClick={() => { reset(); onClose(); }}>Done</Button> : <>
        <Button onClick={() => { reset(); onClose(); }}>Cancel</Button>
        <Button variant="primary" disabled={!rows.length || pending || missingRequired.length > 0} onClick={run}>
          {pending ? `Importing… ${done.toLocaleString()} of ${rows.length.toLocaleString()}` : `Import ${rows.length || ""} rows`}
        </Button>
      </>}>
      {error && <div className="mb-3 rounded-md bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{error}</div>}
      {result ? (
        <div className="space-y-3 text-[13px]">
          <p><span className="font-semibold text-emerald-700">{result.created}</span> {obj.plural.toLowerCase()} created
            {result.failed.length > 0 && <>, <span className="font-semibold text-rose-700">{result.failed.length}</span> rows skipped</>}.</p>
          {result.failed.length > 0 && (
            <ul className="max-h-48 overflow-y-auto rounded-md border border-slate-200 text-xs">
              {result.failed.map((f) => <li key={f.row} className="border-b border-slate-100 px-3 py-1.5">Row {f.row}: {f.message}</li>)}
            </ul>
          )}
        </div>
      ) : !rows.length ? (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-slate-300 px-6 py-10 text-center text-slate-500 hover:border-brand-400 hover:bg-brand-50/40">
          <FileUp size={28} className="text-slate-400" />
          <span className="font-medium text-slate-700">Choose a CSV file</span>
          <span className="text-xs">The first row should contain column headers. Headers that match field names are mapped automatically.</span>
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        </label>
      ) : (
        <div className="space-y-3">
          <p className="text-[13px] text-slate-600">{rows.length} rows found. Map each CSV column to a field:</p>
          {missingRequired.length > 0 && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">Required: {missingRequired.map((f) => f.label).join(", ")}</p>
          )}
          <table className="w-full text-[13px]">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">CSV column</th><th>Sample</th><th>Field</th></tr></thead>
            <tbody>
              {headers.map((h) => (
                <tr key={h} className="border-t border-slate-100">
                  <td className="py-1.5 pr-2 font-medium">{h}</td>
                  <td className="max-w-40 truncate pr-2 text-slate-500">{rows[0]?.[h]}</td>
                  <td className="w-56">
                    <Select className="h-7" value={mapping[h] ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [h]: e.target.value }))}>
                      <option value="">Don&apos;t import</option>
                      {importable.map((f) => <option key={f.key} value={f.key}>{f.label}{f.required ? " *" : ""}</option>)}
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
