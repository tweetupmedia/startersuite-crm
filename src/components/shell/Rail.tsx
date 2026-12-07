"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { House, TrendingUp, LifeBuoy, Megaphone, ShoppingCart, Settings, Layers } from "lucide-react";
import { WORKSPACES, TABS } from "@/lib/nav";
import { setWorkspaceAction } from "@/app/actions";
import { cn } from "@/lib/cn";

const ICONS: Record<string, typeof House> = { house: House, "trending-up": TrendingUp, "life-buoy": LifeBuoy, megaphone: Megaphone, "shopping-cart": ShoppingCart };

export function Rail({ active }: { active: string }) {
  const router = useRouter();
  return (
    <nav className="flex w-[72px] shrink-0 flex-col items-center gap-1 bg-rail py-3 text-slate-300">
      <Link href="/" className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-teal-400 text-white shadow" title="StarterSuite">
        <Layers size={18} />
      </Link>
      {WORKSPACES.map((ws) => {
        const Icon = ICONS[ws.icon] ?? House;
        const isActive = ws.key === active;
        return (
          <button
            key={ws.key}
            onClick={async () => {
              await setWorkspaceAction(ws.key);
              const first = ws.tabs[0] === "home" && ws.key !== "home" ? ws.tabs[1] : ws.tabs[0];
              router.push(TABS[first].href);
              router.refresh();
            }}
            className={cn(
              "group flex w-[60px] flex-col items-center gap-1 rounded-lg py-2 text-[10.5px] font-medium transition-colors",
              isActive ? "bg-white/10 text-white" : "hover:bg-white/5 hover:text-white",
            )}
          >
            <Icon size={18} className={cn(isActive ? "text-teal-300" : "text-slate-400 group-hover:text-slate-200")} />
            {ws.label}
          </button>
        );
      })}
      <div className="flex-1" />
      <Link href="/settings/fields" className="flex w-[60px] flex-col items-center gap-1 rounded-lg py-2 text-[10.5px] font-medium hover:bg-white/5 hover:text-white" title="Setup">
        <Settings size={18} className="text-slate-400" />
        Setup
      </Link>
    </nav>
  );
}
