import { captureDate } from "./gallery-capture";
import { studioPrefix } from "./studio-server";
import sharp from "sharp";
import { Readable } from "node:stream";
import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PIXORA_CONFIG } from "@/components/pixora/lib/config";
import type { Gallery } from "@/components/pixora/lib/types";
import { encodeDisplay, encodeThumbnail, encodeWebpVariants } from "@/lib/image-variants";
import { IMMUTABLE_CACHE } from "@/lib/media";
import { createR2Client, r2 } from "@/lib/r2";
import {
  HIGHLIGHTS_COLLECTION, isGallerySegment, albumSlug, isGalleryId, isPhotoMime, MAX_ALBUMS, MAX_PHOTO_BYTES, MAX_PROJECT_PHOTOS,
  PHOTO_FORMATS, projectSlug, type AlbumDraft, type PhotoSource, type UploadedPhoto,
} from "@/lib/gallery-project";

export class GalleryProjectError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export const galleryBucket = process.env.PIXORA_R2_BUCKET_NAME?.trim() || "pixora";
let pixoraClient: ReturnType<typeof createR2Client> | undefined;

export function galleryStorage() {
  const accessKeyId = process.env.PIXORA_R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.PIXORA_R2_SECRET_ACCESS_KEY?.trim();
  const accountId = process.env.PIXORA_R2_ACCOUNT_ID?.trim();
  if (!accessKeyId && !secretAccessKey && !accountId) return r2();
  if (!accessKeyId || !secretAccessKey) {
    throw new GalleryProjectError("Configure both Pixora R2 credential fields in Vercel Production.", 503);
  }
  return pixoraClient ??= createR2Client(accessKeyId, secretAccessKey, accountId);
}

export function galleryStorageError(error: unknown) {
  if (error instanceof GalleryProjectError) return error;
  if (!(error instanceof S3ServiceException)) return null;
  if (error.name === "NoSuchBucket") {
    return new GalleryProjectError(`R2 could not find the ${galleryBucket} gallery bucket. Check the bucket name and R2 account.`, 502);
  }
  if ([401, 403].includes(error.$metadata.httpStatusCode ?? 0)) {
    return new GalleryProjectError(`R2 denied access to ${galleryBucket}. Check that the Pixora R2 token has Object Read & Write access to this bucket.`, 502);
  }
  return null;
}


export function storagePrefix(project: string) {
  return `${studioPrefix(PIXORA_CONFIG.PREFIX)}/${project}/`;
}

export function manifestKey(project: string) {
  return storagePrefix(project) + PIXORA_CONFIG.GALLERY_FILE;
}

function photoKeys(project: string, album: string, photo: PhotoSource) {
  const prefix = storagePrefix(project) + album;
  return {
    original: `${prefix}/original/${photo.id}.${PHOTO_FORMATS[photo.type]}`,
    thumb: `${prefix}/thumb/${photo.id}.webp`,
    display: `${prefix}/display/${photo.id}.webp`,
  };
}

function cdnUrl(key: string) {
  return PIXORA_CONFIG.R2_BASE_URL + "/" + key.split("/").map(encodeURIComponent).join("/");
}

export function httpStatus(error: unknown) {
  return error instanceof S3ServiceException ? error.$metadata.httpStatusCode : undefined;
}

function requireProjectSlug(name: unknown) {
  const slug = projectSlug(name);
  if (!slug) throw new GalleryProjectError("Enter a valid project name that is available as a gallery link.");
  return slug;
}

async function existingProjectId(slug: string) {
  try {
    const manifest = await galleryStorage().send(new HeadObjectCommand({ Bucket: galleryBucket, Key: manifestKey(slug) }));
    return manifest.Metadata?.["gallery-deleted"] ? "deleted" : manifest.Metadata?.["project-id"] ?? "";
  } catch (error) {
    if (httpStatus(error) === 404) {
      if (PIXORA_CONFIG.GALLERY_FILE === "gallery.json") return null;
      try {
        const legacy = await galleryStorage().send(new HeadObjectCommand({
          Bucket: galleryBucket, Key: storagePrefix(slug) + "gallery.json",
        }));
        return legacy.Metadata?.["gallery-deleted"] ? "deleted" : legacy.Metadata?.["project-id"] ?? "";
      } catch (legacyError) {
        if (httpStatus(legacyError) === 404) return null;
        throw legacyError;
      }
    }
    throw error;
  }
}

export async function checkProjectName(name: unknown) {
  const slug = requireProjectSlug(name);
  const galleryFiles = [...new Set([manifestKey(slug), storagePrefix(slug) + "gallery.json"])];
  for (const key of galleryFiles) {
    const page = await galleryStorage().send(new ListObjectsV2Command({ Bucket: galleryBucket, Prefix: key, MaxKeys: 1 }));
    if (page.Contents?.some((item) => item.Key === key)) {
      throw new GalleryProjectError("This gallery link is taken. Choose a different link.", 409);
    }
  }
}

export async function assertUploadProject(project: string, existing: boolean) {
  const projectId = await existingProjectId(project);
  if (projectId === "deleted" || (existing ? projectId === null : projectId !== null)) {
    throw new GalleryProjectError("This project is unavailable for uploads. Reload the gallery and try again.", 409);
  }
}

export function getPhotoUpload(body: Record<string, unknown>) {
  const existing = body.existing === true;
  const project = existing ? body.project : requireProjectSlug(body.project);
  const album = existing ? body.album : albumSlug(body.album);
  if (!isGallerySegment(project) || !isGallerySegment(album) || !isGalleryId(body.id) || !isPhotoMime(body.type)) {
    throw new GalleryProjectError("Use a valid event name and a JPG, PNG, WebP, or TIFF image.");
  }
  const folder = album === HIGHLIGHTS_COLLECTION ? "highlights" : album;
  return { project, existing, keys: photoKeys(project, folder, { id: body.id, type: body.type }), type: body.type };
}

export async function createPhotoUpload(keys: ReturnType<typeof photoKeys>, type: PhotoSource["type"], size: unknown) {
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 || size > MAX_PHOTO_BYTES) {
    throw new GalleryProjectError("Each source image must be between 1 byte and 60 MB.");
  }
  const uploadUrl = await getSignedUrl(galleryStorage(), new PutObjectCommand({
    Bucket: galleryBucket,
    Key: keys.original,
    ContentType: type,
    ContentLength: size,
  }), { expiresIn: 600, signableHeaders: new Set(["content-type", "content-length"]) });

  return { uploadUrl };
}

async function readSource(keys: ReturnType<typeof photoKeys>, type: PhotoSource["type"]) {
  let source;
  try {
    source = await galleryStorage().send(new GetObjectCommand({ Bucket: galleryBucket, Key: keys.original }));
  } catch (error) {
    if (httpStatus(error) === 404) throw new GalleryProjectError("The source photo was not uploaded.");
    throw error;
  }

  if (!source.Body || source.ContentType !== type || source.ContentLength === undefined ||
      source.ContentLength < 1 || source.ContentLength > MAX_PHOTO_BYTES) {
    if (source.Body instanceof Readable) source.Body.destroy();
    throw new GalleryProjectError("The uploaded photo has an unsupported format or file size.");
  }

  return source.Body.transformToByteArray();
}

const maxGalleryPixels = 150_000_000;

export async function failedPhotoPreview(keys: ReturnType<typeof photoKeys>, type: PhotoSource["type"]) {
  const bytes = await readSource(keys, type);
  return sharp(bytes, { limitInputPixels: maxGalleryPixels, failOn: "none" })
    .rotate().resize(160, 160, { fit: "inside", withoutEnlargement: true }).jpeg().toBuffer();
}

async function convertGalleryPhoto<T>(bytes: Uint8Array, encode: (input: Uint8Array, limit: number) => Promise<T>) {
  // Read the header before allocating a pixel buffer. For large JPEGs, use
  // shrink-on-load here to keep memory bounded for very large originals.
  const info = await sharp(bytes, { limitInputPixels: false }).metadata().catch(() => {
    throw new GalleryProjectError("Cannot read the image header. Re-export the original as a JPEG.");
  });
  const pixels = info.width * info.height;
  const limit = info.format === "jpeg" ? maxGalleryPixels : 80_000_000;
  if (pixels > limit) {
    throw new GalleryProjectError(`This ${info.format.toUpperCase()} is ${info.width} × ${info.height} pixels. Resize it to ${limit / 1e6} MP or less.`);
  }
  try {
    const input = pixels > 80_000_000
      ? await sharp(bytes, { limitInputPixels: limit }).rotate()
          .resize(2400, 2400, { fit: "inside" }).png({ compressionLevel: 1 }).toBuffer()
      : bytes;
    return await encode(input, limit);
  } catch (error) {
    console.error("Gallery preview conversion failed", error);
    throw new GalleryProjectError(`Could not process this ${info.width} × ${info.height} ${info.format.toUpperCase()}. Retry or re-export it as a JPEG.`);
  }
}

export async function prepareGalleryVariants(bytes: Uint8Array) {
  return convertGalleryPhoto(bytes, encodeWebpVariants);
}

type Dimensions = { width: number; height: number };

// The gallery layout needs the actual display dimensions. Older R2 objects
// have no custom metadata, so read just the first WebP chunk, never the original.
async function displaySize(key: string): Promise<Dimensions | null> {
  try {
    const response = await galleryStorage().send(new GetObjectCommand({
      Bucket: galleryBucket, Key: key, Range: "bytes=0-31",
    }));
    if (!response.Body) throw new Error("Missing display response body");
    const data = Buffer.from(await response.Body.transformToByteArray());
    if (data.length < 30 || data.toString("ascii", 0, 4) !== "RIFF" ||
        data.toString("ascii", 8, 12) !== "WEBP") return null;
    let width: number, height: number;
    switch (data.toString("ascii", 12, 16)) {
      case "VP8 ":
        width = data.readUInt16LE(26) & 0x3fff;
        height = data.readUInt16LE(28) & 0x3fff;
        break;
      case "VP8X":
        width = data.readUIntLE(24, 3) + 1;
        height = data.readUIntLE(27, 3) + 1;
        break;
      case "VP8L": {
        const bits = data.readUInt32LE(21);
        width = (bits & 0x3fff) + 1;
        height = ((bits >>> 14) & 0x3fff) + 1;
        break;
      }
      default: return null;
    }
    return width && height && width <= 2400 && height <= 2400 ? { width, height } : null;
  } catch (error) {
    if (httpStatus(error) === 404) return null;
    throw error;
  }
}

export async function storedDimensions(body: Record<string, unknown>) {
  const ids = body.dimensions;
  if (!Array.isArray(ids) || !ids.length || ids.length > 64 || !ids.every(isGalleryId))
    throw new GalleryProjectError("Invalid preview selection.");
  const sources = ids.map(id => getPhotoUpload({ ...body, id, type: "image/jpeg" }));
  await assertUploadProject(sources[0].project, sources[0].existing);
  const sizes: Record<string, Dimensions | null> = {};
  for (let i = 0; i < ids.length; i += 8) {
    await Promise.all(sources.slice(i, i + 8).map(async ({ keys }, offset) => {
      sizes[ids[i + offset]] = await displaySize(keys.display);
    }));
  }
  return sizes;
}

async function hasThumbnail(key: string) {
  try {
    const response = await galleryStorage().send(new HeadObjectCommand({ Bucket: galleryBucket, Key: key }));
    return !!response.ContentLength;
  } catch (error) {
    if (httpStatus(error) === 404) return false;
    throw error;
  }
}

export async function optimizePhoto(keys: ReturnType<typeof photoKeys>, type: PhotoSource["type"], resume = true) {
  const [hasThumb, size] = resume
    ? await Promise.all([hasThumbnail(keys.thumb), displaySize(keys.display)])
    : [false, null] as const;
  if (hasThumb && size) return size;

  const bytes = await readSource(keys, type);
  const capturedAt = await captureDate(bytes);
  const put = (Key: string, Body: Buffer) => galleryStorage().send(new PutObjectCommand({
    Bucket: galleryBucket, Key, Body, ContentType: "image/webp", CacheControl: IMMUTABLE_CACHE,
  }));
  if (size || hasThumb) {
    if (size) {
      await put(keys.thumb, await convertGalleryPhoto(bytes, encodeThumbnail));
      return {...size,capturedAt};
    }
    const display = await convertGalleryPhoto(bytes, encodeDisplay);
    await put(keys.display, display.data);
    return { capturedAt, width: display.info.width, height: display.info.height };
  }
  const { thumb, display, width, height } = await prepareGalleryVariants(bytes);
  await Promise.all([put(keys.thumb, thumb), put(keys.display, display)]);
  return { width, height, capturedAt };
}

export function validateAlbums(input: unknown): AlbumDraft[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_ALBUMS) {
    throw new GalleryProjectError(`Add between 1 and ${MAX_ALBUMS} events.`);
  }

  const albums = new Set<string>();
  const ids = new Set<string>();
  return input.map((album) => {
    const slug = albumSlug(album?.name);
    if (!slug || albums.has(slug)) throw new GalleryProjectError("Each event needs a unique name.");
    albums.add(slug);
    if (!Array.isArray(album.photos) || album.photos.length < 1 ||
        ids.size + album.photos.length > MAX_PROJECT_PHOTOS) {
      throw new GalleryProjectError(`Add photos to every event. A project can contain up to ${MAX_PROJECT_PHOTOS} photos.`);
    }
    const photos = album.photos.map((photo: UploadedPhoto) => {
      if (!isGalleryId(photo?.id) || ids.has(photo.id) || !isPhotoMime(photo.type) ||
          typeof photo.name !== "string" || photo.name.length < 1 || photo.name.length > 255 ||
          /[\/\\\u0000-\u001f\u007f]/.test(photo.name) ||
          !Number.isSafeInteger(photo.width) || photo.width < 1 || photo.width > 2400 ||
          !Number.isSafeInteger(photo.height) || photo.height < 1 || photo.height > 2400) {
        throw new GalleryProjectError("The project contains an invalid photo.");
      }
      ids.add(photo.id);
      return { id: photo.id, type: photo.type, name: photo.name,
        capturedAt: photo.capturedAt===null ? null : typeof photo.capturedAt==="string" && Number.isFinite(Date.parse(photo.capturedAt)) ? new Date(photo.capturedAt).toISOString() : undefined,
        modified:photo.modified && Number.isSafeInteger(photo.modified)&&photo.modified>0&&photo.modified<=Date.now()?photo.modified:undefined,width: photo.width, height: photo.height };
    });
    if (album.coverId !== undefined && !photos.some((photo: UploadedPhoto) => photo.id === album.coverId))
      throw new GalleryProjectError("Choose a cover from this event.");
    return { name: album.name.trim(), photos, ...(album.coverId ? {coverId:album.coverId} : {}) };
  });
}

export async function uploadedKeys(slug: string, album?: string, originals?: Map<string, { bytes: number; etag?: string }>, metadata?:Map<string,{bytes:number;date?:string}>) {
  const keys = new Set<string>();
  const prefix = storagePrefix(slug) + (album ? `${album}/` : "");
  let token: string | undefined;
  do {
    const page = await galleryStorage().send(new ListObjectsV2Command({
      Bucket: galleryBucket, Prefix: prefix, ContinuationToken: token,
    }));
    for (const item of page.Contents ?? []) {
      if (!item.Key || !item.Size) continue;
      keys.add(item.Key);
      metadata?.set(item.Key,{bytes:item.Size,date:item.LastModified?.toISOString()});
      if (item.Key.includes("/original/")) {
        originals?.set(item.Key, { bytes: item.Size, etag: item.ETag?.replaceAll('"', "") });
      }
    }
    token = page.NextContinuationToken;
  } while (token);
  return keys;
}

export function galleryPhoto(slug: string, album: string, photo: UploadedPhoto, available: Set<string>) {
  const keys = photoKeys(slug, album, photo);
  if (!Object.values(keys).every((key) => available.has(key))) {
    throw new GalleryProjectError("Some photos are missing from storage. Retry their uploads.");
  }
  return {
    id: photo.id, capturedAt:photo.capturedAt, modified:photo.modified, name: photo.name.replace(/\.[^.]+$/, ""), originalFilename: photo.name,
    original: cdnUrl(keys.original), thumb: cdnUrl(keys.thumb), display: cdnUrl(keys.display),
    width: photo.width, height: photo.height,
  };
}

export async function publishGallery(body: Record<string, unknown>) {
  if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 90) throw new GalleryProjectError("Enter a project name.");
  const slug = requireProjectSlug(body.link ?? body.name);
  const name = (body.name as string).trim();
  if (!isGalleryId(body.projectId)) throw new GalleryProjectError("Invalid project ID.");
  const path = `/${encodeURIComponent(slug)}`;
  const existing = await existingProjectId(slug);
  if (existing === body.projectId) return { path };
  if (existing !== null) throw new GalleryProjectError("This gallery link is taken. Choose a different link.", 409);

  const drafts = validateAlbums(body.albums);
  const available = await uploadedKeys(slug);
  const albums = drafts.map((draft) => {
    const id = albumSlug(draft.name);
    const photos = draft.photos.map((photo) => galleryPhoto(slug, id, photo, available));
    const cover = photos.find(photo => photo.id === draft.coverId) ?? photos[0];
    return {
      id, name: draft.name, thumbnail: cover.thumb, coverImage: cover.display,
      photoCount: photos.length, sections: [{ name: "Photos", photos }],
    };
  });
  const gallery: Gallery = { layout:body.layout==="albums"||body.layout==="direct"?body.layout:undefined, createdAt:new Date().toISOString(),projectName: name, coverImage: albums[0].coverImage, albums };

  try {
    await galleryStorage().send(new PutObjectCommand({
      Bucket: galleryBucket, Key: manifestKey(slug), Body: JSON.stringify(gallery),
      ContentType: "application/json", CacheControl: "no-store", IfNoneMatch: "*",
      Metadata: { "project-id": body.projectId, "access": "pins" },
    }));
  } catch (error) {
    if (httpStatus(error) !== 412) throw error;
    if (await existingProjectId(slug) !== body.projectId) {
      throw new GalleryProjectError("This gallery link is taken. Choose a different link.", 409);
    }
  }
  return { path };
}
