import { initializeGalleryPins } from "@/lib/gallery-access";
import { studioRoute } from "@/lib/studio-server";
import { NextResponse } from "next/server";
import { listGalleries } from "@/lib/gallery-admin-r2";
import { checkProjectName, GalleryProjectError, galleryStorageError, publishGallery } from "@/lib/gallery-project-r2";
import { galleryAdminStatus } from "@/lib/require-session";

export const runtime = "nodejs";

async function handleGET(req: Request) {
  const status = await galleryAdminStatus();
  if (status) return NextResponse.json({ error: status === 401 ? "Sign in first." : "Gallery admin access is required." }, { status });
  try {
    const params = new URL(req.url).searchParams;
    if (!params.has("name")) return NextResponse.json(await listGalleries(params.get("cursor") ?? undefined));
    await checkProjectName(params.get("name"));
    return NextResponse.json({ available: true });
  } catch (error) {
    const storageError = galleryStorageError(error);
    if (storageError) return NextResponse.json({ error: storageError.message }, { status: storageError.status });
    console.error("Could not read galleries", error);
    const message = new URL(req.url).searchParams.has("name") ? "Could not check the project name." : "Could not load the galleries.";
    return NextResponse.json({ error: message + " Try again." }, { status: 500 });
  }
}

async function handlePOST(req: Request) {
  const status = await galleryAdminStatus();
  if (status) return NextResponse.json({ error: status === 401 ? "Sign in first." : "Gallery admin access is required." }, { status });
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new GalleryProjectError("Invalid project.");
    const published = await publishGallery(body);
    await initializeGalleryPins(decodeURIComponent(published.path.slice(1)),body.projectId);
    return NextResponse.json(published);
  } catch (error) {
    const storageError = galleryStorageError(error);
    if (storageError) return NextResponse.json({ error: storageError.message }, { status: storageError.status });
    console.error("Could not publish gallery", error);
    return NextResponse.json({ error: "Could not publish the project. Try again." }, { status: 500 });
  }
}

export const GET = studioRoute(handleGET, true);

export const POST = studioRoute(handlePOST, true);
