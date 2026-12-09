import { NextResponse } from "next/server";
import { checkProjectName, GalleryProjectError, galleryStorageError, publishGallery } from "@/lib/gallery-project-r2";
import { galleryAdminStatus } from "@/lib/require-session";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const status = await galleryAdminStatus();
  if (status) return NextResponse.json({ error: status === 401 ? "Sign in first." : "Gallery admin access is required." }, { status });
  try {
    await checkProjectName(new URL(req.url).searchParams.get("name"));
    return NextResponse.json({ available: true });
  } catch (error) {
    const storageError = galleryStorageError(error);
    if (storageError) return NextResponse.json({ error: storageError.message }, { status: storageError.status });
    console.error("Could not check gallery name", error);
    return NextResponse.json({ error: "Could not check the project name. Try again." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const status = await galleryAdminStatus();
  if (status) return NextResponse.json({ error: status === 401 ? "Sign in first." : "Gallery admin access is required." }, { status });
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw new GalleryProjectError("Invalid project.");
    return NextResponse.json(await publishGallery(body));
  } catch (error) {
    const storageError = galleryStorageError(error);
    if (storageError) return NextResponse.json({ error: storageError.message }, { status: storageError.status });
    console.error("Could not publish gallery", error);
    return NextResponse.json({ error: "Could not publish the project. Try again." }, { status: 500 });
  }
}
