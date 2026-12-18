import "../dashboard/dashboard.css";
import "./quotes.css";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/require-session";
import { isPetalHost } from "@/lib/studios";
import { withStudio } from "@/lib/studio-server";
import { studioDb } from "@/lib/prisma";
import { LoginForm } from "@/components/dashboard/login-form";
import { Appearance, StudioName } from "@/components/dashboard/appearance";
import { Landscape } from "@/components/dashboard/landscape";
import { initial } from "./defaults";
import type { Sent } from "./quotation";
import { Composer } from "./composer";

export const metadata = { title: "Quotations | Petal Stories", robots: { index: false, follow: false } };
export default async function Admin() {
  if (!isPetalHost((await headers()).get("host"))) notFound();
  if (!(await requireSession()))
    return (
      <main data-dashboard data-brand="petal" className="sign-in">
        <div className="login-art">
          <Landscape />
          <StudioName petal />
          <div className="art-caption">
            <span>Photography studio</span>
            <p>
              Little beginnings,
              <br />
              <i>lasting memories.</i>
            </p>
          </div>
        </div>
        <section>
          <Appearance />
          <div className="login-inner">
            <StudioName petal />
            <div className="eyebrow">Private studio</div>
            <h1>Welcome back</h1>
            <p>Sign in to prepare and send quotations.</p>
            <LoginForm quotation />
          </div>
        </section>
      </main>
    );
  const rows = await withStudio(true, () =>
    studioDb().siteContent.findMany({
      where: { section: { startsWith: "admin-quote:" } },
      orderBy: { updatedAt: "desc" },
    }),
  );
  const latest = new Map<string, Sent>();
  for (const row of rows) {
    const item = row.data as unknown as Sent;
    if (!latest.has(item.id)) latest.set(item.id, item);
  }
  return <Composer initial={initial} history={[...latest.values()]} />;
}
