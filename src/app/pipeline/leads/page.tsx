import type { Metadata } from "next";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/session";
import { listUsers } from "@/lib/data/records";
import { getLeadBoard } from "@/lib/data/boards";
import { LEAD_STATUSES } from "@/lib/objects";
import { Board } from "@/components/board/Board";

export const metadata: Metadata = { title: "Lead board" };

type Search = Promise<Record<string, string | undefined>>;

export default async function LeadBoardPage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const session = await getSession();
  const { cards, users, ownerId } = await withTenant(session, async (tx) => {
    const users = await listUsers(tx);
    const ownerId = users.some((u) => u.id === sp.owner) ? sp.owner! : null;
    const cards = await getLeadBoard(tx, { ownerId, q: sp.q ?? null, showClosed: sp.closed === "1" });
    return { cards, users, ownerId };
  });
  return (
    <Board
      kind="lead"
      title="Lead board"
      columns={LEAD_STATUSES}
      cards={cards}
      users={users.map((u) => ({ id: u.id, name: u.name }))}
      ownerId={ownerId ?? ""}
      q={sp.q ?? ""}
      showClosed={sp.closed === "1"}
      listHref="/leads"
      closedColumns={["unqualified", "converted"]}
      blockedColumns={["converted"]}
    />
  );
}
