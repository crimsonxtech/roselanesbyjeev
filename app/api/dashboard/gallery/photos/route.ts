import { unlinkedPhotos } from "@/lib/gallery-admin-r2";
import { studioRoute } from "@/lib/studio-server";
import { NextResponse } from "next/server";
import { storedDimensions, failedPhotoPreview, assertUploadProject, createPhotoUpload, GalleryProjectError, galleryStorageError, getPhotoUpload, optimizePhoto } from "@/lib/gallery-project-r2";
import { galleryAdminStatus } from "@/lib/require-session";

export const runtime = "nodejs";

async function handle(req: Request, process: boolean) {
  const status = await galleryAdminStatus();
  if (status) return NextResponse.json({ error: status === 401 ? "Sign in first." : "Gallery admin access is required." }, { status });
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new GalleryProjectError("Invalid photo.");
    if (!process && body.scan === true) return NextResponse.json(await unlinkedPhotos(body));
    if (!process && body.dimensions) return NextResponse.json(await storedDimensions(body));
    const { project, existing, keys, type } = getPhotoUpload(body);
    await assertUploadProject(project, existing);
    return NextResponse.json(process ? await optimizePhoto(keys, type, body.fresh !== true) : await createPhotoUpload(keys, type, body.size));
  } catch (error) {
    const storageError = galleryStorageError(error);
    if (storageError) return NextResponse.json({ error: storageError.message }, { status: storageError.status });
    console.error("Gallery photo operation failed", error);
    return NextResponse.json({ error: "Could not prepare the photo. Try again." }, { status: 500 });
  }
}

export const POST = studioRoute((req) => handle(req, false), true);
export const PUT = studioRoute((req) => handle(req, true), true);

// A failed conversion may never have written a thumbnail. Generate a
// best-effort preview only for an authenticated gallery administrator.
export const GET = studioRoute(async (req) => {
  const status = await galleryAdminStatus();
  if (status) return new Response(null, { status });
  try {
    const params = Object.fromEntries(new URL(req.url).searchParams);
    const { keys, type } = getPhotoUpload({ ...params, existing: params.existing === "true" });
    const jpeg = await failedPhotoPreview(keys, type);
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}, true);
