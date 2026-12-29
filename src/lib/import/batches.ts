/**
 * Splits import rows into batches small enough for one server call. Server
 * Actions reject bodies over 1 MB, and small batches let the UI show progress.
 */
export const MAX_BATCH_ROWS = 250;
const MAX_BATCH_BYTES = 500_000;

export function splitBatches<T>(rows: T[], maxRows = MAX_BATCH_ROWS, maxBytes = MAX_BATCH_BYTES): T[][] {
  const encoder = new TextEncoder();
  const out: T[][] = [];
  let batch: T[] = [];
  let bytes = 0;
  for (const row of rows) {
    const size = encoder.encode(JSON.stringify(row)).length + 1;
    if (batch.length && (batch.length >= maxRows || bytes + size > maxBytes)) {
      out.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(row);
    bytes += size;
  }
  if (batch.length) out.push(batch);
  return out;
}
