"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Search, ChevronDown, Building2 } from "lucide-react";
import { TABS, type Workspace } from "@/lib/nav";
import { switchUserAction } from "@/app/actions";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/cn";

type DirectoryEntry = { userId: string; name: string; role: string; orgId: string; orgName: string };

export function TopBar({ workspace, session, directory }: {
  workspace: Workspace;
  session: { userId: string; userName: string; orgName: string; role: string };
  directory: DirectoryEntry[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="flex h-12 items-center gap-4 px-5">
        <div className="flex items-baseline gap-2">
          <span className="text-[15px] font-semibold tracking-tight">StarterSuite</span>
          <span className="text-xs font-medium text-brand-600">{workspace.label}</span>
        </div>
        <form
          className="relative mx-auto w-full max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search accounts, contacts, leads, deals…"
            className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 text-[13px] focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </form>
        <div className="relative">
          <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-slate-100" disabled={pending}>
            <Avatar name={session.userName} size={26} color="#5243e0" />
            <span className="hidden text-left leading-tight md:block">
              <span className="block text-[12.5px] font-medium">{session.userName}</span>
              <span className="block text-[11px] text-slate-500">{session.orgName}</span>
            </span>
            <ChevronDown size={14} className="text-slate-400" />
          </button>
          {open && (
            <div className="absolute right-0 top-10 z-50 w-72 rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
              <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Switch user (demo)</p>
              {Object.entries(Object.groupBy(directory, (d) => d.orgName)).map(([org, users]) => (
                <div key={org} className="py-1">
                  <p className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-500"><Building2 size={12} />{org}</p>
                  {users!.map((u) => (
                    <button
                      key={u.userId}
                      onClick={() => start(async () => {
                        await switchUserAction(u.userId);
                        setOpen(false);
                        router.push("/");
                        router.refresh();
                      })}
                      className={cn("flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-slate-50", u.userId === session.userId && "bg-brand-50")}
                    >
                      <span>{u.name}</span>
                      <span className="text-[11px] capitalize text-slate-400">{u.role}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-4 scrollbar-thin">
        {workspace.tabs.map((k) => {
          const t = TABS[k];
          return (
            <Link
              key={k}
              href={t.href}
              className={cn(
                "whitespace-nowrap border-b-2 px-3 py-2 text-[13px] font-medium transition-colors",
                isActive(t.href) ? "border-brand-600 text-brand-700" : "border-transparent text-slate-600 hover:text-slate-900",
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
