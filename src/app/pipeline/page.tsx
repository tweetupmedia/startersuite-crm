import type { Metadata } from "next";
import { withTenant } from "@/db/client";
import { getSession } from "@/lib/session";
import { listUsers } from "@/lib/data/records";
import { getPipelineBoard } from "@/lib/data/boards";
import { OPPORTUNITY_STAGES } from "@/lib/objects";
import { Board } from "@/components/board/Board";

export const metadata: Metadata = { title: "Pipeline" };

type Search = Promise<Record<string, string | undefined>>;

export default async function PipelinePage({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const session = await getSession();
  const { cards, users, ownerId } = await withTenant(session, async (tx) => {
    const users = await listUsers(tx);
    const ownerId = users.some((u) => u.id === sp.owner) ? sp.owner! : null;
    const cards = await getPipelineBoard(tx, { ownerId, q: sp.q ?? null, showClosed: sp.closed === "1" });
    return { cards, users, ownerId };
  });
  return (
    <Board
      kind="opportunity"
      title="Pipeline"
      columns={OPPORTUNITY_STAGES}
      cards={cards}
      users={users.map((u) => ({ id: u.id, name: u.name }))}
      ownerId={ownerId ?? ""}
      q={sp.q ?? ""}
      showClosed={sp.closed === "1"}
      listHref="/opportunities"
      closedColumns={["closed_won", "closed_lost"]}
    />
  );
}
