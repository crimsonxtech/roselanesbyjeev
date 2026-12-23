import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { withStudio } from "./studio-server";
import { requireGallery } from "./gallery-admin-r2";
import { previewAllowed } from "./gallery-access";
import { safeDecode } from "@/components/pixora/lib/params";
import { isGallerySegment } from "./gallery-project";
import { isPetalHost, studioOrigin } from "./studios";

type Page = { client: string; album?: string };

export async function galleryPreview(petal: boolean, params: Page) {
  const requested = safeDecode(params.client);
  const id = params.album && safeDecode(params.album);
  if (!isGallerySegment(requested) || (id && !isGallerySegment(id))) return;
  const item=await withStudio(petal,()=>requireGallery(requested,true));
  const client=item.slug;
  const {gallery}=item;
  if (gallery.passwordProtected) return;
  const album = gallery.albums?.find(item => item.id === id);
  if (id && id !== "favorites" && !album) return;
  const cover = album?.coverImage || gallery.coverImage || gallery.albums?.[0]?.coverImage;
  if (!cover || !await withStudio(petal,()=>previewAllowed(client,cover,item))) return;
  const name = gallery.coupleNames || gallery.projectName;
  return { client, id, cover, name: album ? album.name + " · " + name : name };
}

export async function galleryMetadata(host: string, params: Page): Promise<Metadata> {
  const petal = isPetalHost(host);
  const studio = petal ? "Petal Stories" : "Roselanes by Jeev";
  const title = studio + " | Pixora";
  const preview = await galleryPreview(petal, params).catch(() => undefined);
  if (!preview) return { title };
  const { id, cover, name } = preview;
  const origin = studioOrigin(petal, host).replace("https://roselanesbyjeev.in", "https://www.roselanesbyjeev.in");
  const path = "/" + encodeURIComponent(safeDecode(params.client));
  const image = new URL("/api/gallery-preview" + path, origin);
  if (id) image.searchParams.set("album", id);
  image.searchParams.set("v", createHash("sha256").update(cover).digest("hex").slice(0, 16));
  const description = "View the photo gallery by " + studio + ".";
  return {
    title, description,
    openGraph: {
      type: "website", siteName: studio, title: name, description,
      url: origin + path + (id ? "/" + encodeURIComponent(id) : ""),
      images: [{ url: image.href, type: "image/jpeg", width: 1200, height: 630, alt: name }],
    },
    twitter: { card: "summary_large_image", title: name, description, images: [image.href] },
  };
}
