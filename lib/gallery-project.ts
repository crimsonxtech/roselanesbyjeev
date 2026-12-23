import type { Watermark } from "./gallery-watermark";
import type { CoverFocus } from "@/components/pixora/lib/types";
export const MAX_PHOTO_BYTES = 60 * 1024 * 1024;
export const MAX_PROJECT_PHOTOS = 5000;
export const MAX_ALBUMS = 50;
export const HIGHLIGHTS_COLLECTION = "$highlights";

export const PHOTO_FORMATS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/tiff": "tif",
} as const;

export type PhotoMime = keyof typeof PHOTO_FORMATS;
export type PhotoSource = { id: string; type: PhotoMime };
export type UploadedPhoto = PhotoSource & {capturedAt?:string|null; modified?:number; name: string; width: number; height: number };
export type AlbumDraft = { coverId?: string; name: string; photos: UploadedPhoto[] };

const reserved = new Set(["api", "admin", "dashboard", "login", "brand", "fonts", "pixora", "petalstories"]);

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


export function isGallerySegment(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 255 &&
    value === value.trim() && value !== "." && value !== ".." && !/[\/\\%?#\u0000-\u001f\u007f]/.test(value);
}

export type GalleryListItem = {
  photos?: number;
  layout?: string;
  slug: string;
  title: string;
  cover?: string;
  albums?: number;
  deleting?: boolean;
  interrupted?: string[];
};

export type RecoveryEntry = {
  id: string;
  slug: string;
  title: string;
  label: string;
  kind: "Gallery" | "Album" | "Tab" | "Photos" | "Personal album";
  expiresAt: number;
};

export type GalleryEdit = {
  undo?: RecoveryEntry;
  design?: import("./gallery-design").GalleryDesign;
  sortBy?: import("./gallery-library").GallerySort;
  highlightsSort?: import("./gallery-library").GallerySort;
    layout?: "direct" | "albums";
    links?: string[];

  watermark?: Watermark;
  allOrder?:string[];
  revision: string;
  name: string;
  cover: string;
  coverFocus?: CoverFocus;
  albums: import("@/components/pixora/lib/types").Album[];
  highlights: import("@/components/pixora/lib/types").Photo[];
  cleanupPending?: boolean;
};

export type GalleryOperation =
  | {action:"design"; design: import("./gallery-design").GalleryDesign | null}
  | {action:"tab-photos"; album:string; section:number; indices:number[]; mode:"detach"|"delete"; deleteTab:boolean}
  | { action:"link"; link:string }
  | { action:"layout"; layout:"direct"|"albums"; name?:string }
  | { action: "watermark"; watermark: Watermark }
  | {action:"organize"; sortBy?:import("./gallery-library").GallerySort; mode:"move"|"copy"|"remove"|"order"; source?:string; tab?:number; indices:number[]; destination?:string; target?:number}
  | { action: "add-tab" | "rename-tab"; album: string; section: number; name: string }
  | { action: "delete-tab"; target?:number; album: string; section: number }
  | { action: "move-tab" | "move-photo"; album: string; section: number; target: number; index?: number }
  | { action: "set-cover-focus"; scope: "gallery" | "album"; album?: string; focus?: CoverFocus }
  | { action: "set-cover"; focus?: CoverFocus; scope: "gallery" | "album"; album: string; section: number; index: number }
  | { action: "rename"; name: string }
  | { action: "add-album"; name: string }
  | { action: "rename-album"; album: string; name: string }
  | { action: "order-albums"; order: string[] }
  | { action: "add-photos"; album: string; section: number; photos: UploadedPhoto[] }
  | { action: "order-photos"; album: string; section: number; order: number[] }
  | { action: "rename-photo"; album: string; section: number; index: number; name: string }
  | { action: "delete-photo"; album: string; section: number; index: number }
  | { action: "delete-album"; album: string }
  | { action: "cleanup" };
