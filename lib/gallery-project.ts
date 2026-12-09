export const MAX_PHOTO_BYTES = 60 * 1024 * 1024;
export const MAX_PROJECT_PHOTOS = 5000;
export const MAX_ALBUMS = 50;

export const PHOTO_FORMATS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/tiff": "tif",
} as const;

export type PhotoMime = keyof typeof PHOTO_FORMATS;
export type PhotoSource = { id: string; type: PhotoMime };
export type UploadedPhoto = PhotoSource & { name: string; width: number; height: number };
export type AlbumDraft = { name: string; photos: UploadedPhoto[] };

const reserved = new Set(["api", "dashboard", "login", "brand", "fonts", "pixora"]);

export function gallerySlug(name: unknown) {
  if (typeof name !== "string" || name.trim().length > 90) return "";
  return name.trim().normalize("NFC").toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
}

export function projectSlug(name: unknown) {
  const slug = gallerySlug(name);
  return reserved.has(slug) ? "" : slug;
}

export function albumSlug(name: unknown) {
  const slug = gallerySlug(name);
  return slug === "favorites" ? "" : slug;
}

export function isPhotoMime(value: unknown): value is PhotoMime {
  return typeof value === "string" && Object.hasOwn(PHOTO_FORMATS, value);
}

export function isGalleryId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}
