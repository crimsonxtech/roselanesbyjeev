import { studioRoute } from "@/lib/studio-server";
import { accessRequest } from "@/lib/gallery-access";
import { galleryAdminStatus } from "@/lib/require-session";

async function handle(req: Request, ctx: { params: Promise<{ project: string }> }) {
  const status = await galleryAdminStatus();
  if (status) return Response.json({ error: "Gallery admin required." }, { status });
  return accessRequest(req, (await ctx.params).project, true);
}
export const GET = studioRoute(handle, true);
export const POST = studioRoute(handle, true);
