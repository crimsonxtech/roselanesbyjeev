import { studioRoute } from "@/lib/studio-server";
import { downloadPortfolio } from "@/lib/portfolio-download";

export const GET = studioRoute(downloadPortfolio);
