import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Rail } from "@/components/shell/Rail";
import { TopBar } from "@/components/shell/TopBar";
import { getSession } from "@/lib/session";
import { authDirectory } from "@/db/client";
import { workspaceByKey } from "@/lib/nav";

export const metadata: Metadata = {
  title: { default: "StarterSuite CRM", template: "%s · StarterSuite" },
  description: "Multi-tenant CRM for startups",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [session, directory, store] = await Promise.all([getSession(), authDirectory(), cookies()]);
  const workspace = workspaceByKey(store.get("ssc_ws")?.value);
  return (
    <html lang="en">
      <body>
        <div className="flex h-screen overflow-hidden">
          <Rail active={workspace.key} />
          <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
            <TopBar
              workspace={workspace}
              session={{ userId: session.userId, userName: session.userName, orgName: session.orgName, role: session.role }}
              directory={directory.map((d) => ({ userId: d.user_id, name: d.full_name, role: d.role, orgId: d.organization_id, orgName: d.organization_name }))}
            />
            <main className="flex-1">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
