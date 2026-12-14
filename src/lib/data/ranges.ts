export type RangeKey = "this_quarter" | "this_year" | "last_12m" | "all";

export const RANGES: { key: RangeKey; label: string }[] = [
  { key: "this_quarter", label: "This quarter" },
  { key: "this_year", label: "This year" },
  { key: "last_12m", label: "Last 12 months" },
  { key: "all", label: "All time" },
];
