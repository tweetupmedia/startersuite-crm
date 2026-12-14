"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setActivityStatusAction } from "@/app/actions";

export function TaskCheckbox({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <input type="checkbox" aria-label="Complete task" disabled={pending} className="mt-0.5 h-4 w-4 accent-emerald-600"
      onChange={() => start(async () => { await setActivityStatusAction("/", id, true); router.refresh(); })} />
  );
}
