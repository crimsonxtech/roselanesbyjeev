import { studioRoute } from "@/lib/studio-server";
import { NextResponse } from "next/server";
import { deleteGallery, editGallery, readGallery, requireGalleryFolder } from "@/lib/gallery-admin-r2";
import { GalleryProjectError, galleryStorageError } from "@/lib/gallery-project-r2";
import { galleryAdminStatus } from "@/lib/require-session";

export const runtime = "nodejs";
type Context = { params: Promise<{ project: string }> };

async function handle(req: Request, { params }: Context) {
  const status = await galleryAdminStatus();
  if (status) return NextResponse.json({ error: status === 401 ? "Sign in first." : "Gallery admin access is required." }, { status });
  try {
    const slug = requireGalleryFolder((await params).project);
    if (req.method === "GET") return NextResponse.json(await readGallery(slug));
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new GalleryProjectError("Invalid gallery change.");
    return NextResponse.json(req.method === "DELETE" ? await deleteGallery(slug, body.revision) : await editGallery(slug, body));
  } catch (error) {
    const detail = galleryStorageError(error);
    if (detail) return NextResponse.json({ error: detail.message }, { status: detail.status });
    console.error("Gallery management request failed", error);
    return NextResponse.json({ error: "Could not complete the gallery change. Try again." }, { status: 500 });
  }
}

export const GET = studioRoute(handle, true);
export const PATCH = studioRoute(handle, true);
export const DELETE = studioRoute(handle, true);
