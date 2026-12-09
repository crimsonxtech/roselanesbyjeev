import { Readable } from "node:stream";
import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PIXORA_CONFIG } from "@/components/pixora/lib/config";
import type { Gallery } from "@/components/pixora/lib/types";
import { encodeWebpVariants } from "@/lib/image-variants";
import { IMMUTABLE_CACHE } from "@/lib/media";
import { createR2Client, r2 } from "@/lib/r2";
import {
  albumSlug, isGalleryId, isPhotoMime, MAX_ALBUMS, MAX_PHOTO_BYTES, MAX_PROJECT_PHOTOS,
  PHOTO_FORMATS, projectSlug, type AlbumDraft, type PhotoSource, type UploadedPhoto,
} from "@/lib/gallery-project";

export class GalleryProjectError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

const bucket = process.env.PIXORA_R2_BUCKET_NAME?.trim() || "pixora";
let pixoraClient: ReturnType<typeof createR2Client> | undefined;

function galleryStorage() {
  const accessKeyId = process.env.PIXORA_R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.PIXORA_R2_SECRET_ACCESS_KEY?.trim();
  const accountId = process.env.PIXORA_R2_ACCOUNT_ID?.trim();
  if (!accessKeyId && !secretAccessKey && !accountId) return r2;
  if (!accessKeyId || !secretAccessKey) {
    throw new GalleryProjectError("Configure both Pixora R2 credential fields in Vercel Production.", 503);
  }
  return pixoraClient ??= createR2Client(accessKeyId, secretAccessKey, accountId);
}

export function galleryStorageError(error: unknown) {
  if (error instanceof GalleryProjectError) return error;
  if (!(error instanceof S3ServiceException)) return null;
  if (error.name === "NoSuchBucket") {
    return new GalleryProjectError(`R2 could not find the ${bucket} gallery bucket. Check the bucket name and R2 account.`, 502);
  }
  if ([401, 403].includes(error.$metadata.httpStatusCode ?? 0)) {
    return new GalleryProjectError(`R2 denied access to ${bucket}. Check that the Pixora R2 token has Object Read & Write access to this bucket.`, 502);
  }
  return null;
}


function storagePrefix(project: string) {
  return `${PIXORA_CONFIG.PREFIX}/${project}/`;
}

function manifestKey(project: string) {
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

function httpStatus(error: unknown) {
  return error instanceof S3ServiceException ? error.$metadata.httpStatusCode : undefined;
}

function requireProjectSlug(name: unknown) {
  const slug = projectSlug(name);
  if (!slug) throw new GalleryProjectError("Enter a valid project name that is available as a gallery link.");
  return slug;
}

async function existingProjectId(slug: string) {
  try {
    const manifest = await galleryStorage().send(new HeadObjectCommand({ Bucket: bucket, Key: manifestKey(slug) }));
    return manifest.Metadata?.["project-id"] ?? "";
  } catch (error) {
    if (httpStatus(error) === 404) return null;
    throw error;
  }
}

export async function checkProjectName(name: unknown) {
  const slug = requireProjectSlug(name);
  const key = manifestKey(slug);
  const page = await galleryStorage().send(new ListObjectsV2Command({
    Bucket: bucket, Prefix: key, MaxKeys: 1,
  }));
  if (page.Contents?.some((item) => item.Key === key)) {
    throw new GalleryProjectError("This project link already exists. Choose a different name.", 409);
  }
}

export function getPhotoUpload(body: Record<string, unknown>) {
  const project = requireProjectSlug(body.project);
  const album = albumSlug(body.album);
  if (!album || !isGalleryId(body.id) || !isPhotoMime(body.type)) {
    throw new GalleryProjectError("Use a valid album name and a JPG, PNG, WebP, or TIFF image.");
  }
  return { keys: photoKeys(project, album, { id: body.id, type: body.type }), type: body.type };
}

export async function createPhotoUpload(keys: ReturnType<typeof photoKeys>, type: PhotoSource["type"], size: unknown) {
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 || size > MAX_PHOTO_BYTES) {
    throw new GalleryProjectError("Each source image must be between 1 byte and 60 MB.");
  }
  const uploadUrl = await getSignedUrl(galleryStorage(), new PutObjectCommand({
    Bucket: bucket,
    Key: keys.original,
    ContentType: type,
    ContentLength: size,
  }), { expiresIn: 600, signableHeaders: new Set(["content-type", "content-length"]) });

  return { uploadUrl };
}

export async function optimizePhoto(keys: ReturnType<typeof photoKeys>, type: PhotoSource["type"]) {
  let source;
  try {
    source = await galleryStorage().send(new GetObjectCommand({ Bucket: bucket, Key: keys.original }));
  } catch (error) {
    if (httpStatus(error) === 404) throw new GalleryProjectError("The source photo was not uploaded.");
    throw error;
  }

  if (!source.Body || source.ContentType !== type || source.ContentLength === undefined ||
      source.ContentLength < 1 || source.ContentLength > MAX_PHOTO_BYTES) {
    if (source.Body instanceof Readable) source.Body.destroy();
    throw new GalleryProjectError("The uploaded photo has an unsupported format or file size.");
  }

  const bytes = await source.Body.transformToByteArray();
  const { thumb, display, width, height } = await encodeWebpVariants(bytes, 80_000_000).catch(() => {
    throw new GalleryProjectError("This photo could not be decoded. Use a valid image under 80 megapixels.");
  });

  await Promise.all([
    galleryStorage().send(new PutObjectCommand({ Bucket: bucket, Key: keys.thumb, Body: thumb, ContentType: "image/webp", CacheControl: IMMUTABLE_CACHE })),
    galleryStorage().send(new PutObjectCommand({ Bucket: bucket, Key: keys.display, Body: display, ContentType: "image/webp", CacheControl: IMMUTABLE_CACHE })),
  ]);
  return { width, height };
}

function validateAlbums(input: unknown): AlbumDraft[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_ALBUMS) {
    throw new GalleryProjectError(`Add between 1 and ${MAX_ALBUMS} albums.`);
  }

  const albums = new Set<string>();
  const ids = new Set<string>();
  return input.map((album) => {
    const slug = albumSlug(album?.name);
    if (!slug || albums.has(slug)) throw new GalleryProjectError("Each album needs a unique name.");
    albums.add(slug);
    if (!Array.isArray(album.photos) || album.photos.length < 1 ||
        ids.size + album.photos.length > MAX_PROJECT_PHOTOS) {
      throw new GalleryProjectError(`Add photos to every album. A project can contain up to ${MAX_PROJECT_PHOTOS} photos.`);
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
      return { id: photo.id, type: photo.type, name: photo.name, width: photo.width, height: photo.height };
    });
    return { name: album.name.trim(), photos };
  });
}

async function uploadedKeys(slug: string) {
  const keys = new Set<string>();
  let token: string | undefined;
  do {
    const page = await galleryStorage().send(new ListObjectsV2Command({
      Bucket: bucket, Prefix: storagePrefix(slug), ContinuationToken: token,
    }));
    for (const item of page.Contents ?? []) {
      if (item.Key && item.Size && item.Size > 0) keys.add(item.Key);
    }
    token = page.NextContinuationToken;
  } while (token);
  return keys;
}

export async function publishGallery(body: Record<string, unknown>) {
  const slug = requireProjectSlug(body.name);
  const name = (body.name as string).trim();
  if (!isGalleryId(body.projectId)) throw new GalleryProjectError("Invalid project ID.");
  const path = `/${encodeURIComponent(slug)}`;
  const existing = await existingProjectId(slug);
  if (existing === body.projectId) return { path };
  if (existing !== null) throw new GalleryProjectError("This project link already exists.", 409);

  const drafts = validateAlbums(body.albums);
  const available = await uploadedKeys(slug);
  const albums = drafts.map((draft) => {
    const id = albumSlug(draft.name);
    const photos = draft.photos.map((photo) => {
      const keys = photoKeys(slug, id, photo);
      if (!Object.values(keys).every((key) => available.has(key))) {
        throw new GalleryProjectError("Some photos are missing from storage. Retry their uploads.");
      }
      return {
        id: photo.id, name: photo.name.replace(/\.[^.]+$/, ""), originalFilename: photo.name,
        original: cdnUrl(keys.original), thumb: cdnUrl(keys.thumb), display: cdnUrl(keys.display),
        width: photo.width, height: photo.height,
      };
    });
    return {
      id, name: draft.name, thumbnail: photos[0].thumb, coverImage: photos[0].display,
      photoCount: photos.length, sections: [{ name: "Photos", photos }],
    };
  });
  const gallery: Gallery = { projectName: name, coverImage: albums[0].coverImage, albums };

  try {
    await galleryStorage().send(new PutObjectCommand({
      Bucket: bucket, Key: manifestKey(slug), Body: JSON.stringify(gallery),
      ContentType: "application/json", CacheControl: "no-store", IfNoneMatch: "*",
      Metadata: { "project-id": body.projectId },
    }));
  } catch (error) {
    if (httpStatus(error) !== 412) throw error;
    if (await existingProjectId(slug) !== body.projectId) {
      throw new GalleryProjectError("This project link already exists.", 409);
    }
  }
  return { path };
}
