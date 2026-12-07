"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtCurrency } from "@/lib/format";

// Validated categorical order (adjacent-pair CVD safe): blue, orange, aqua, yellow.
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600"];
const AXIS = { fontSize: 11, fill: "#64748b" };
const GRID = "#eef2f6";

const money = (v: number) => fmtCurrency(v, true);

function TooltipBox({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-slate-800">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center justify-between gap-4 text-slate-600">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />{p.name}</span>
          <span className="font-medium tabular text-slate-800">{fmtCurrency(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

export function RevenueTrend({ data }: { data: { label: string; won: number; pipeline: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} />
        <YAxis tickFormatter={money} tick={AXIS} tickLine={false} axisLine={false} width={56} />
        <Tooltip content={<TooltipBox />} cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} />
        <Legend itemSorter={null} iconType="plainline" wrapperStyle={{ fontSize: 12, color: "#475569" }} />
        <Line type="linear" dataKey="won" name="Closed won" stroke={SERIES[0]} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
        <Line type="linear" dataKey="pipeline" name="Open pipeline" stroke={SERIES[1]} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function StageBars({ data }: { data: { label: string; amount: number; deals: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }} barCategoryGap={6}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" tickFormatter={money} tick={AXIS} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="label" tick={AXIS} tickLine={false} axisLine={false} width={104} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: "#f1f5f9" }} />
        <Bar dataKey="amount" name="Open amount" fill={SERIES[0]} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ForecastStack({ data }: { data: { label: string; closed: number; commit: number; bestCase: number; pipeline: number }[] }) {
  const series = [
    { key: "closed", name: "Closed", color: SERIES[0] },
    { key: "commit", name: "Commit", color: SERIES[1] },
    { key: "bestCase", name: "Best case", color: SERIES[2] },
    { key: "pipeline", name: "Pipeline", color: SERIES[3] },
  ];
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barCategoryGap="30%">
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} />
        <YAxis tickFormatter={money} tick={AXIS} tickLine={false} axisLine={false} width={56} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: "#f1f5f9" }} />
        <Legend itemSorter={null} iconType="square" wrapperStyle={{ fontSize: 12, color: "#475569" }} />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} stackId="f" fill={s.color} stroke="#fff" strokeWidth={2}
            radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
