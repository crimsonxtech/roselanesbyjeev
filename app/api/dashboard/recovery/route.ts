import { studioRoute } from "@/lib/studio-server";
import { galleryAdminStatus } from "@/lib/require-session";
import { recentDeletions, restoreRecovery } from "@/lib/gallery-recovery";
import { galleryStorageError } from "@/lib/gallery-project-r2";

export const maxDuration = 60;
async function handle(req: Request) {
  if (
    req.method === "POST" &&
    (!req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site")
  ) {
    return Response.json({ error: "Invalid request." }, { status: 403 });
  }
  const status = await galleryAdminStatus();
  if (status) return Response.json({ error: "Gallery admin access required." }, { status });
  try {
    return Response.json(
      req.method === "GET" ? await recentDeletions() : await restoreRecovery((await req.json()).id),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const detail = galleryStorageError(e);
    if (!detail) console.error("Gallery recovery failed", e);
    return Response.json(
      { error: detail?.message || "Could not access recently deleted items. Try again." },
      { status: detail?.status || 500 },
    );
  }
}
export const GET = studioRoute(handle, true);
export const POST = studioRoute(handle, true);
