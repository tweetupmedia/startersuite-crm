import { describe, expect, it } from "vitest";
import { splitBatches } from "@/lib/import/batches";

describe("import batches", () => {
  it("keeps every row, in order, within the row limit", () => {
    const rows = Array.from({ length: 5000 }, (_, i) => ({ email: `p${i}@example.test` }));
    const batches = splitBatches(rows);
    expect(Math.max(...batches.map((b) => b.length))).toBeLessThanOrEqual(250);
    expect(batches.flat()).toEqual(rows);
  });

  it("splits long rows by size, counting bytes rather than characters", () => {
    const rows = Array.from({ length: 10 }, () => ({ note: "é".repeat(100_000) }));
    expect(splitBatches(rows).map((b) => b.length)).toEqual([2, 2, 2, 2, 2]);
  });

  it("returns nothing for an empty file", () => {
    expect(splitBatches([])).toEqual([]);
  });
});
