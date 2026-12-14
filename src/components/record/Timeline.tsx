"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Calendar, CheckSquare, Mail, Phone, StickyNote, ChevronDown, ChevronRight, ArrowDownLeft, ArrowUpRight, Clock, MapPin } from "lucide-react";
import type { CrmObject } from "@/db/schema";
import type { TimelineItem } from "@/lib/data/domain";
import { logActivityAction, setActivityStatusAction } from "@/app/actions";
import { Avatar, Button, Input, Label, Select, Textarea } from "@/components/ui";
import { fmtDateTime, fmtRelative } from "@/lib/format";
import { cn } from "@/lib/cn";

type Kind = TimelineItem["type"];

const META: Record<Kind, { label: string; icon: typeof Mail; color: string; verb: string }> = {
  email: { label: "Email", icon: Mail, color: "bg-sky-100 text-sky-700", verb: "Email" },
  call: { label: "Log a Call", icon: Phone, color: "bg-emerald-100 text-emerald-700", verb: "Call" },
  event: { label: "New Event", icon: Calendar, color: "bg-violet-100 text-violet-700", verb: "Event" },
  task: { label: "New Task", icon: CheckSquare, color: "bg-amber-100 text-amber-800", verb: "Task" },
  note: { label: "Note", icon: StickyNote, color: "bg-slate-200 text-slate-700", verb: "Note" },
};

const FILTERS: { key: "all" | Kind; label: string }[] = [
  { key: "all", label: "All" }, { key: "email", label: "Emails" }, { key: "call", label: "Calls" },
  { key: "event", label: "Events" }, { key: "task", label: "Tasks" }, { key: "note", label: "Notes" },
];

/** Center column: quick-action composer plus a chronological stream of every interaction. */
export function Timeline({ objectKey, recordId, items, rollup }: { objectKey: CrmObject; recordId: string; items: TimelineItem[]; rollup: boolean }) {
  const [filter, setFilter] = useState<"all" | Kind>("all");
  const [insightsOnly, setInsightsOnly] = useState(false);

  const visible = items.filter((i) => (filter === "all" || i.type === filter) && (!insightsOnly || i.type === "call" || i.type === "event" || (i.type === "email" && i.direction === "inbound")));
  const upcoming = visible.filter((i) => i.status === "open").sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const past = visible.filter((i) => i.status !== "open");
  const byMonth = useMemo(() => {
    const m = new Map<string, TimelineItem[]>();
    for (const i of past) {
      const k = new Date(i.occurredAt).toLocaleDateString("en-US", { month: "long", year: "numeric" });
      m.set(k, [...(m.get(k) ?? []), i]);
    }
    return [...m.entries()];
  }, [past]);

  const counts = Object.fromEntries(FILTERS.map((f) => [f.key, f.key === "all" ? items.length : items.filter((i) => i.type === f.key).length]));

  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <Composer objectKey={objectKey} recordId={recordId} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 bg-slate-50/70 px-4 py-2">
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button key={f.key} onClick={() => setFilter(f.key)}
              className={cn("rounded-full px-2.5 py-1 text-xs font-medium", filter === f.key ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-200")}>
              {f.label} <span className="opacity-70">{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-slate-600" title="Show only conversations: calls, meetings and replies">
          <input type="checkbox" className="accent-brand-600" checked={insightsOnly} onChange={(e) => setInsightsOnly(e.target.checked)} />
          Conversations only
        </label>
      </div>
      {rollup && <p className="px-4 pt-3 text-[11.5px] text-slate-500">Includes activity logged on this account&apos;s contacts, opportunities and cases.</p>}
      <div className="px-4 py-3">
        <Section title="Upcoming & Overdue" items={upcoming} defaultOpen empty="Nothing scheduled. Create a task or event above." />
        {byMonth.map(([month, list]) => <Section key={month} title={month} items={list} defaultOpen />)}
        {past.length === 0 && upcoming.length === 0 && <p className="py-6 text-center text-[13px] text-slate-500">No activity yet.</p>}
      </div>
    </section>
  );
}

function Section({ title, items, defaultOpen, empty }: { title: string; items: TimelineItem[]; defaultOpen?: boolean; empty?: string }) {
  const [open, setOpen] = useState(defaultOpen ?? true);
  return (
    <div className="mb-3">
      <button onClick={() => setOpen((o) => !o)} className="mb-2 flex w-full items-center gap-1.5 text-[12.5px] font-semibold text-slate-700">
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{title}
        <span className="h-px flex-1 bg-slate-200" />
        <span className="text-[11px] font-normal text-slate-400">{items.length}</span>
      </button>
      {open && (items.length ? <ol className="relative ml-3 border-l border-slate-200">{items.map((i) => <Entry key={i.id} item={i} />)}</ol>
        : empty ? <p className="ml-5 text-xs text-slate-500">{empty}</p> : null)}
    </div>
  );
}

function Entry({ item }: { item: TimelineItem }) {
  const router = useRouter();
  const path = usePathname();
  const [expanded, setExpanded] = useState(false);
  const [pending, start] = useTransition();
  const m = META[item.type];
  const Icon = m.icon;
  const overdue = item.status === "open" && new Date(item.occurredAt) < new Date();

  return (
    <li className="relative mb-3 ml-5">
      <span className={cn("absolute -left-[33px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white", m.color)}><Icon size={12} /></span>
      <div className="rounded-md border border-slate-200 p-3 hover:border-slate-300">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            {item.type === "task" && (
              <input type="checkbox" aria-label="Mark complete" className="mt-0.5 h-4 w-4 accent-emerald-600" disabled={pending} checked={item.status === "completed"}
                onChange={(e) => start(async () => { await setActivityStatusAction(path, item.id, e.target.checked); router.refresh(); })} />
            )}
            <button onClick={() => setExpanded((x) => !x)} className="min-w-0 text-left">
              <p className={cn("text-[13px] font-medium text-slate-800", item.status === "completed" && item.type === "task" && "text-slate-500 line-through")}>
                {item.subject}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-slate-500">
                <span>{m.verb}</span>
                {item.direction && <span className="inline-flex items-center gap-0.5">{item.direction === "inbound" ? <ArrowDownLeft size={11} /> : <ArrowUpRight size={11} />}{item.direction}</span>}
                {item.callOutcome && <span>· {item.callOutcome}</span>}
                {item.durationMinutes != null && <span className="inline-flex items-center gap-0.5"><Clock size={11} />{item.durationMinutes} min</span>}
                {item.location && <span className="inline-flex items-center gap-0.5"><MapPin size={11} />{item.location}</span>}
                {item.priority === "high" && <span className="font-medium text-rose-600">High priority</span>}
                {item.related.map((r) => <Link key={r.href} href={r.href} className="text-brand-700 hover:underline">{r.label}</Link>)}
              </p>
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className={cn("text-[11.5px] tabular", overdue ? "font-medium text-rose-600" : "text-slate-500")} title={fmtDateTime(item.occurredAt)}>
              {overdue ? "Overdue · " : ""}{fmtRelative(item.occurredAt)}
            </span>
            {item.ownerName && <Avatar name={item.ownerName} color={item.ownerColor} size={20} />}
          </div>
        </div>
        {expanded && item.body && <p className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-2 text-[13px] text-slate-700">{item.body}</p>}
        {!expanded && item.body && <p className="mt-1 line-clamp-1 text-[12.5px] text-slate-500">{item.body}</p>}
      </div>
    </li>
  );
}

function toLocalInput(d: Date) {
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

function Composer({ objectKey, recordId }: { objectKey: CrmObject; recordId: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<Kind>("email");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [to, setTo] = useState("");
  const [outcome, setOutcome] = useState("Connected");
  const [duration, setDuration] = useState("15");
  const [direction, setDirection] = useState<"outbound" | "inbound">("outbound");
  const [start, setStart] = useState(() => toLocalInput(new Date(Date.now() + 86400000)));
  const [end, setEnd] = useState(() => toLocalInput(new Date(Date.now() + 86400000 + 3600000)));
  const [location, setLocation] = useState("");
  const [priority, setPriority] = useState<"low" | "normal" | "high">("normal");
  const [error, setError] = useState<string | null>(null);
  const [pending, startT] = useTransition();

  const reset = () => { setSubject(""); setBody(""); setTo(""); setLocation(""); setError(null); };

  const submit = () => startT(async () => {
    const iso = (v: string) => (v ? new Date(v).toISOString() : null);
    const payload = {
      email: { type: "email" as const, subject, body: to ? `To: ${to}\n\n${body}` : body, direction, status: "completed" as const },
      call: { type: "call" as const, subject: subject || "Call", body, callOutcome: outcome, durationMinutes: Number(duration) || null, direction, status: "completed" as const },
      event: { type: "event" as const, subject, body, occurredAt: iso(start), endsAt: iso(end), location, status: new Date(start) > new Date() ? "open" as const : "completed" as const },
      task: { type: "task" as const, subject, body, occurredAt: iso(start), priority, status: "open" as const },
      note: { type: "note" as const, subject: subject || body.split("\n")[0].slice(0, 80) || "Note", body, status: "completed" as const },
    }[tab];
    const r = await logActivityAction(objectKey, recordId, payload);
    if (!r.ok) return setError(r.error);
    reset();
    router.refresh();
  });

  return (
    <div className="p-4">
      <div className="mb-3 flex gap-1 overflow-x-auto">
        {(Object.keys(META) as Kind[]).map((k) => {
          const Icon = META[k].icon;
          return (
            <button key={k} onClick={() => { setTab(k); setError(null); }}
              className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[12.5px] font-medium", tab === k ? "bg-brand-50 text-brand-700 ring-1 ring-brand-200" : "text-slate-600 hover:bg-slate-100")}>
              <Icon size={13} />{META[k].label}
            </button>
          );
        })}
      </div>
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {tab === "email" && (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Input placeholder="To (logged with the email)" value={to} onChange={(e) => setTo(e.target.value)} />
            <Select value={direction} onChange={(e) => setDirection(e.target.value as "inbound" | "outbound")} className="w-32"><option value="outbound">Sent</option><option value="inbound">Received</option></Select>
          </div>
        )}
        {tab !== "note" && <Input placeholder={tab === "call" ? "Call subject (optional)" : "Subject"} value={subject} onChange={(e) => setSubject(e.target.value)} />}
        {tab === "call" && (
          <div className="grid grid-cols-3 gap-2">
            <div><Label>Outcome</Label><Select value={outcome} onChange={(e) => setOutcome(e.target.value)}>{["Connected", "Left voicemail", "No answer", "Meeting booked", "Wrong number"].map((o) => <option key={o}>{o}</option>)}</Select></div>
            <div><Label>Direction</Label><Select value={direction} onChange={(e) => setDirection(e.target.value as "inbound" | "outbound")}><option value="outbound">Outbound</option><option value="inbound">Inbound</option></Select></div>
            <div><Label>Minutes</Label><Input type="number" min={0} value={duration} onChange={(e) => setDuration(e.target.value)} /></div>
          </div>
        )}
        {tab === "event" && (
          <div className="grid grid-cols-3 gap-2">
            <div><Label>Starts</Label><Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div><Label>Ends</Label><Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
            <div><Label>Location</Label><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Zoom, office…" /></div>
          </div>
        )}
        {tab === "task" && (
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Due</Label><Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div><Label>Priority</Label><Select value={priority} onChange={(e) => setPriority(e.target.value as "low" | "normal" | "high")}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></Select></div>
          </div>
        )}
        <Textarea placeholder={tab === "email" ? "Write or paste the email…" : tab === "note" ? "Write a note…" : "Notes (optional)"} value={body} onChange={(e) => setBody(e.target.value)} className="min-h-16" />
        <div className="flex items-center justify-between">
          <p className="text-xs text-rose-600">{error}</p>
          <Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : tab === "email" ? "Log email" : tab === "note" ? "Save note" : "Save"}</Button>
        </div>
      </form>
    </div>
  );
}
