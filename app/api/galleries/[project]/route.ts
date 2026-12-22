import { studioRoute } from "@/lib/studio-server";
import { accessRequest } from "@/lib/gallery-access";

async function handle(req: Request, ctx: { params: Promise<{ project: string }> }) {
  return accessRequest(req, (await ctx.params).project);
}
export const GET = studioRoute(handle);
export const POST = studioRoute(handle);
