import { Building2, Contact, Target, Briefcase, Package, BookOpen, LifeBuoy, Megaphone } from "lucide-react";
import type { CrmObject } from "@/db/schema";
import { cn } from "@/lib/cn";

const MAP: Record<CrmObject, { icon: typeof Building2; bg: string }> = {
  account: { icon: Building2, bg: "bg-indigo-500" },
  contact: { icon: Contact, bg: "bg-violet-500" },
  lead: { icon: Target, bg: "bg-orange-500" },
  opportunity: { icon: Briefcase, bg: "bg-amber-500" },
  product: { icon: Package, bg: "bg-teal-600" },
  price_book: { icon: BookOpen, bg: "bg-cyan-600" },
  case: { icon: LifeBuoy, bg: "bg-rose-500" },
  campaign: { icon: Megaphone, bg: "bg-pink-500" },
};

export function ObjectIcon({ object, size = 28, muted }: { object: CrmObject; size?: number; muted?: boolean }) {
  const { icon: Icon, bg } = MAP[object];
  if (muted) return <Icon size={size} />;
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-md text-white", bg)} style={{ width: size, height: size }}>
      <Icon size={size * 0.55} />
    </span>
  );
}
