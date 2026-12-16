import { studioRoute } from "@/lib/studio-server";
import { requireSession } from "@/lib/require-session";
import { downloadPortfolio } from "@/lib/portfolio-download";

export const GET = studioRoute(async (...args: Parameters<typeof downloadPortfolio>) => {
  if (!(await requireSession())) return new Response("Unauthorized", { status: 401 });
  return downloadPortfolio(...args);
}, true);
