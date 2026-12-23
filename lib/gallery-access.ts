import {recoveryStore} from "./gallery-recovery";
import type {Prisma} from "@/generated/prisma/client";
import { captureDate } from "./gallery-capture";
import { markedDownload } from "./gallery-watermark-server";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { prisma } from "./prisma";
import { editRevision, localKey, requireGallery, requireGalleryFolder } from "./gallery-admin-r2";
import {
  galleryBucket,
  galleryStorage,
  uploadedKeys,
  storagePrefix,
  GalleryProjectError,
} from "./gallery-project-r2";
import { getAllPhotos } from "@/components/pixora/lib/gallery";
import type { Gallery, Photo } from "@/components/pixora/lib/types";
import { getResend } from "./resend";
import { isPetal } from "./studio-server";
import { studioSubject } from "./studio-email";

type Role = "guest" | "client";
type Pin = Role | "download";
type Album = { id: string; email: string; name: string; photos: string[] };
type Access = {
  recheckUntil?:number;
  visibility?: "private" | "public";
  publicVersion?: string;
  encrypted?: Partial<Record<Pin, string>>;
  estimatedCreatedAt?: string;
  checkedRevision?: string;
  expiresAt?: string;
  remainingMs?:number;
  renewedAt?: string;
  versions: Partial<Record<Pin, string>>;
  pins: Partial<Record<Pin, string>>;
  favorites: string[];
  hidden: string[];
  albums: Album[];
  limits: Record<string, number[]>;
  codes: Record<string, { email: string; hash: string; until: number; attempts: number }>;
};
type Session = { id: string; role: Role; version: string; download?: string; email?: string; expires: number };
type Input = {
  indices?: number[];
  revision?: string;
  visibility?: "private" | "public";
  role?: Pin;
  projectId?: string;
  expiresAt?: string | null;
  action: string;
  pin: string;
  email: string;
  code: string;
  name: string;
  album: string;
  ids: string[];
  add: boolean;
} & Partial<Record<Pin, string>>;
const headers = { "Cache-Control": "private, no-store" };
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
const fail = (error: string, status = 400) => reply({ error }, status);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
function sign(...values: string[]) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw Error("Missing authentication secret");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["pixora-v1", ...values]))
    .digest("base64url");
}
function matches(a: string, b: string) {
  return a.length === b.length && timingSafeEqual(Buffer.from(a, "utf16le"), Buffer.from(b, "utf16le"));
}
export function photoId(p: Photo) {
  return digest(p.original || p.display || p.thumb);
}
const empty = (): Access => ({
  versions: {},
  pins: {},
  favorites: [],
  hidden: [],
  albums: [],
  limits: {},
  codes: {},
});
function limited(state: Access, key: string, max: number, period = 600000) {
  const now = Date.now();
  const times = (state.limits[key] = (state.limits[key] ?? []).filter((t) => t > now - period));
  if (times.length >= max) return true;
  times.push(now);
  return false;
}
// A Vercel deployment may precede the additive migration. Never interpret a
// database connection failure as an unconfigured project.
let migrated = false;
async function ready() {
  if (!migrated) {
    const [row] = await prisma.$queryRaw<
      { ready: boolean }[]
    >`SELECT to_regclass('public."GalleryAccess"') IS NOT NULL AS ready`;
    migrated = row.ready;
  }
  return migrated;
}
// Older galleries and signed sessions used the former role name. Keep the exact
// verifier and version so changing the label does not rotate any credentials.
function normalize(state: Access) {
  for (const values of [state.pins, state.versions]) {
    const old = values as typeof values & { couple?: string };
    if (old.couple) {
      values.client ??= old.couple;
      delete old.couple;
    }
  }
  return state;
}
function pinKey(project: string, role: Pin) {
  return Buffer.from(sign("gallery-pin-encryption-v1", project, role), "base64url");
}
function seal(project: string, role: Pin, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", pinKey(project, role), iv);
  return Buffer.concat([iv, cipher.update(value, "utf8"), cipher.final(), cipher.getAuthTag()]).toString(
    "base64url",
  );
}
function reveal(state: Access, project: string, role?: Pin) {
  if (role !== "client" && role !== "guest" && role !== "download") return fail("Invalid PIN type.");
  const encrypted = state.encrypted?.[role];
  if (!encrypted) return fail("This older PIN still works. Re-enter and save it to enable viewing.");
  const bytes = Buffer.from(encrypted, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", pinKey(project, role), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(-16));
  const pin = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString();
  return reply({ pin });
}
async function read(project: string, media = false) {
  if (!(await ready())) return empty();
  const [row] = await (media
    ? prisma.$queryRaw<
        { state: Access }[]
      >`SELECT jsonb_build_object('recheckUntil',state->'recheckUntil','visibility',state->'visibility','publicVersion',state->'publicVersion','expiresAt',state->'expiresAt','versions',state->'versions','pins',state->'pins','hidden',state->'hidden') AS state FROM public."GalleryAccess" WHERE project=${project}`
    : prisma.$queryRaw<{ state: Access }[]>`SELECT state FROM public."GalleryAccess" WHERE project=${project}`);
  return normalize(row?.state ?? {...empty(),recheckUntil:Infinity});
}
// Serialize changes per gallery so two devices cannot overwrite each other's selections.
async function change(project: string, fn: (s: Access, tx: Prisma.TransactionClient) => Response | Promise<Response>) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO public."GalleryAccess" VALUES (${project},${JSON.stringify(empty())}::jsonb) ON CONFLICT DO NOTHING`;
    const [row] = await tx.$queryRaw<
      { state: Access }[]
    >`SELECT state FROM public."GalleryAccess" WHERE project=${project} FOR UPDATE`;
    const result = await fn(normalize(row.state),tx);
    await tx.$executeRaw`UPDATE public."GalleryAccess" SET state=${JSON.stringify(row.state)}::jsonb WHERE project=${project}`;
    return result;
  });
}
function indexGallery(slug: string, item: Awaited<ReturnType<typeof requireGallery>>) {
  const project = storagePrefix(slug) + (item.metadata["project-id"] || "legacy");
  const photos = new Map<string, Photo>();
  const urls = new Map<string, string>();
  for (const photo of getAllPhotos(item.gallery)) {
    const id = photoId(photo);
    photos.set(id, photo);
    for (const url of [photo.thumb, photo.display, photo.original]) if (url) urls.set(url, id);
  }
  // Some older manifests store separate cover files outside the sections.
  for (const url of [
    item.gallery.coverImage,
    ...(item.gallery.albums ?? []).flatMap((a) => [a.thumbnail, a.coverImage]),
  ]) {
    if (url && !urls.has(url) && localKey(slug, url)) {
      const id = digest(url);
      photos.set(id, { thumb: url, display: url });
      urls.set(url, id);
    }
  }
  return {
    project,
    slug,
    photos,
    urls,
    manifest: item.key,
    revision: editRevision(item),
    etag: item.revision,
    gallery: item.gallery,
    legacy: item.metadata.access !== "pins" && !item.gallery.passwordProtected,
  };
}
type Index = ReturnType<typeof indexGallery>;
// Only immutable media lookups use this short cache. Permissions are always read live.
const cache = new Map<string, { index: Index; until: number }>();
async function indexFor(slug: string, media: boolean, previewPhoto: boolean) {
  const key = storagePrefix(slug);
  const hit = cache.get(key);
  if (media && hit && hit.until > Date.now()) {
    const state=previewPhoto?await read(hit.index.project,true):undefined;
    if(state && (state.recheckUntil??0)<=Date.now())return {index:hit.index,state};
    // Always check originals for watermark updates and polling for deletions.
    const current = await galleryStorage().send(
      new HeadObjectCommand({ Bucket: galleryBucket, Key: hit.index.manifest }),
    );
    if (current.ETag === hit.index.etag) return {index:hit.index,state};
  }
  const item = await requireGallery(slug, true);
  const index = indexGallery(item.slug, item);
  if (cache.size >= 8) cache.delete(cache.keys().next().value!);
  cache.set(key, { index, until: Date.now() + 15000 });
  return {index,state:undefined};
}
// Scan once on the first authorized gallery read. Never hold a database
// transaction open during R2 pagination or on a thumbnail request.
const dating = new Map<string, Promise<string | undefined>>();
async function creationDate(slug: string, index: Index, state: Access) {
  if (index.gallery.createdAt || state.estimatedCreatedAt)
    return index.gallery.createdAt || state.estimatedCreatedAt;
  if (state.checkedRevision === index.revision || !(await ready())) return;
  const { project } = index;
  const pending = dating.get(project);
  if (pending) return pending;
  const lookup = (async () => {
    const originals = new Set(
      getAllPhotos(index.gallery)
        .map((p) => localKey(slug, p.original))
        .filter(Boolean),
    );
    if (!originals.size) return;
    const metadata = new Map<string, { bytes: number; date?: string }>();
    await uploadedKeys(slug, undefined, undefined, metadata);
    let first: string | undefined;
    for (const [key, file] of metadata) {
      if (originals.has(key) && file.date && (!first || file.date < first)) first = file.date;
    }
    let saved: string | undefined;
    await change(project, (current) => {
      if (!current.estimatedCreatedAt && first) current.estimatedCreatedAt = first;
      current.checkedRevision = index.revision;
      saved = current.estimatedCreatedAt;
      return reply({ ok: true });
    });
    return saved;
  })()
    .catch(() => {
      console.warn("Gallery date lookup failed. Will retry on a later visit.");
      return undefined;
    })
    .finally(() => dating.delete(project));
  dating.set(project, lookup);
  return lookup;
}
function sessionFor(token: string | undefined, project: string, state: Access) {
  if (!token) return;
  const [payload, signature] = token.split(".");
  if (!signature || !matches(sign("session", project, payload), signature)) return;
  const s = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
  if (String(s.role) === "couple") s.role = "client";
  if (state.visibility === "public") {
    if (s.role === "guest" && state.publicVersion && s.version === state.publicVersion && s.expires > Date.now())
      return s;
    return;
  }
  if (s.expires > Date.now() && state.pins[s.role] && s.version === state.versions[s.role]) return s;
}
function grant(project: string, session: Session, key: string) {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const response = reply({ ok: true });
  response.cookies.set(key, payload + "." + sign("session", project, payload), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/galleries/",
    expires: new Date(session.expires),
  });
  return response;
}
export function visibleGallery(
  slug: string,
  index: Index,
  state: Access,
  isClient: boolean,
  preview = false,
): Gallery {
  const hidden = new Set(isClient ? [] : state.hidden);
  const { gallery, urls } = index;
  const src = (id: string, kind: string) => {
    if (preview) {
      const p = index.photos.get(id);
      const key = localKey(slug, kind === "thumb" ? p?.thumb : p?.display);
      return key ? "/api/dashboard/gallery-media?key=" + encodeURIComponent(key) : "";
    }
    return "/api/galleries/" + encodeURIComponent(slug) + "?photo=" + id + "&kind=" + kind;
  };
  const convert = (photos: Photo[]) =>
    photos.flatMap((p) => {
      const id = photoId(p);
      return hidden.has(id)
        ? []
        : [
            {
              id,
              name: p.name,
              date: p.date,
              width: p.width,
              height: p.height,
              originalFilename: p.originalFilename,
              thumb: src(id, "thumb"),
              display: src(id, "display"),
              original: src(id, "original"),
            },
          ];
    });
  const cover = (url?: string, kind = "display") => {
    const id = url && urls.get(url);
    return id && !hidden.has(id) ? src(id, kind) : "";
  };
  const albums = (gallery.albums ?? []).map((a) => {
    const sections = a.sections.map((s) => ({ name: s.name, photos: convert(s.photos) }));
    const photos = sections.flatMap((s) => s.photos);
    return {
      id: a.id,
      name: a.name,
      sections,
      allOrder: a.allOrder?.flatMap((url) => {
        const id = urls.get(url);
        return id && !hidden.has(id) ? [id] : [];
      }),
      photoCount: new Set(photos.map((p) => p.id)).size,
      thumbnail: cover(a.thumbnail, "thumb") || photos[0]?.thumb,
      coverFocus: cover(a.coverImage) ? a.coverFocus : undefined,
      coverImage: cover(a.coverImage) || photos[0]?.display,
    };
  });
  const highlights = convert(gallery.highlights ?? []);
  return {
    design: gallery.design,
    watermark: gallery.watermark?.enabled ? gallery.watermark : undefined,
    layout: gallery.layout,
    allOrder: gallery.allOrder?.flatMap((url) => {
      const id = urls.get(url);
      return id && !hidden.has(id) ? [id] : [];
    }),
    projectName: gallery.projectName,
    coupleNames: gallery.coupleNames,
    albums,
    highlights,
    coverFocus: cover(gallery.coverImage) ? gallery.coverFocus : undefined,
    coverImage:
      cover(gallery.coverImage) || albums.find((a) => a.coverImage)?.coverImage || highlights[0]?.display || "",
  };
}
export async function previewAllowed(slug: string, url: string, item: Awaited<ReturnType<typeof requireGallery>>) {
  const index = indexGallery(slug, item);
  const id = index.urls.get(url);
  const state = await read(index.project, true);
  return !!id && !expired(state) && !state.hidden.includes(id);
}
function selections(state: Access, index: Index, session?: Session) {
  const isClient = !session || session.role === "client";
  const hidden = new Set(state.hidden);
  const valid = (ids: string[]) => ids.filter((id) => index.photos.has(id) && (isClient || !hidden.has(id)));
  return {
    configured: !!state.pins.client,
    publicAccess: state.visibility === "public",
    isClient,
    email: session?.email,
    favorites: isClient ? valid(state.favorites) : [],
    hidden: isClient ? valid(state.hidden) : [],
    albums: state.albums
      .filter((a) => !session || a.email === session.email)
      .map((a) => ({ ...a, photos: valid(a.photos) })),
  };
}
function setPins(state: Access, project: string, b: Partial<Record<Pin, string>>) {
  const pins = { ...state.pins };
  const encrypted = { ...state.encrypted };
  for (const role of ["guest", "client", "download"] as const) {
    const value = b[role];
    if (!value && pins[role]) continue;
    if (typeof value !== "string" || !/^\d{4}$/.test(value)) return fail("Enter exactly 4 digits for each PIN.");
    pins[role] = sign("pin", project, value);
    encrypted[role] = seal(project, role, value);
  }
  if (new Set(Object.values(pins)).size !== 3) return fail("Use three different PINs.");
  for (const role of ["guest", "client", "download"] as const)
    if (pins[role] !== state.pins[role]) state.versions[role] = randomUUID();
  state.pins = pins;
  state.encrypted = encrypted;
  state.limits = {};
  return reply({ ok: true });
}
function generatePins(state: Access, project: string) {
  const used = new Set(Object.values(state.pins));
  const values: Partial<Record<Pin, string>> = {};
  for (const role of ["client", "guest", "download"] as const) {
    let pin: string;
    do {
      pin = String(randomInt(1000, 10000));
    } while (used.has(sign("pin", project, pin)));
    used.add(sign("pin", project, pin));
    values[role] = pin;
  }
  return setPins(state, project, values);
}

export async function initializeGalleryPins(slug: string, projectId: string) {
  const project = storagePrefix(slug) + projectId;
  // Publication may be retried after a lost response. Never rotate on retry.
  return change(project, (state) =>
    Object.keys(state.pins).length ? reply({ ok: true }) : generatePins(state, project),
  );
}

function expired(state: Access) {
  return !!state.expiresAt && Date.parse(state.expiresAt) <= Date.now();
}
function adminChange(state: Access, project: string, b: Input) {
  if (b.action === "visibility") {
    if (b.visibility !== "private" && b.visibility !== "public") return fail("Invalid visibility.");
    if (b.projectId !== undefined && !project.endsWith("/" + b.projectId))
      return fail("Gallery has changed.", 409);
    state.visibility = b.visibility;
    state.publicVersion = b.visibility === "public" ? randomUUID() : undefined;
    return reply({ ok: true });
  }
  if (b.action === "regenerate-pins") return generatePins(state, project);
  if (b.action === "pins") return setPins(state, project, b);
  if (b.action === "pause-expiry") {
    const remaining=Date.parse(state.expiresAt??"")-Date.now();
    if(!(remaining>0))return fail("Choose a future expiration before pausing.",409);
    state.remainingMs=remaining;
    delete state.expiresAt;
    return reply({ok:true});
  }
  if (b.action === "resume-expiry") {
    if(!state.remainingMs)return fail("Expiration is not paused.",409);
    state.expiresAt=new Date(Date.now()+state.remainingMs).toISOString();
    delete state.remainingMs;
    return reply({ok:true});
  }
  if (b.action !== "expiry") return fail("Invalid action.");
  const next = b.expiresAt;
  if (next !== null && (typeof next !== "string" || !Number.isFinite(Date.parse(next))))
    return fail("Choose a valid expiration date.");
  const previous=state.remainingMs ? Date.now()+state.remainingMs : Date.parse(state.expiresAt??"");
  if (next && Date.parse(next)>Math.max(Date.now(),previous))
    state.renewedAt = new Date().toISOString();
  delete state.remainingMs;
  state.expiresAt = next ? new Date(next).toISOString() : undefined;
  return reply({ ok: true });
}
// Cache legacy EXIF independently so media authorization never loads the date index.
async function readCaptureDates(slug: string, index: Index, indices: number[]) {
  const photos = getAllPhotos(index.gallery);
  if (indices.some((i) => !Number.isInteger(i) || !photos[i])) return fail("Invalid photo.");
  const key = "capture:" + index.project;
  const [row] = await prisma.$queryRaw<
    { state: Record<string, string | null> }[]
  >`SELECT state FROM public."GalleryAccess" WHERE project=${key}`;
  const known = row?.state ?? {};
  const found: Record<string, string | null> = {};
  for (let start = 0; start < indices.length; start += 8) {
    await Promise.all(
      indices.slice(start, start + 8).map(async (i) => {
        const photo = photos[i],
          id = photoId(photo);
        if (id in known || id in found) return;
        const Key = localKey(slug, photo.original || photo.display);
        if (!Key) {
          found[id] = null;
          return;
        }
        try {
          const res = await galleryStorage().send(
            new GetObjectCommand({ Bucket: galleryBucket, Key, Range: "bytes=0-131071" }),
          );
          if (res.Body) found[id] = await captureDate(await res.Body.transformToByteArray());
        } catch {
          // A transient read failure must not become a permanent missing date.
        }
      }),
    );
  }
  if (Object.keys(found).length)
    await prisma.$executeRaw`INSERT INTO public."GalleryAccess" AS g (project,state) VALUES (${key},${JSON.stringify(found)}::jsonb) ON CONFLICT (project) DO UPDATE SET state=g.state || EXCLUDED.state`;
  const dates = { ...known, ...found };
  const result = indices.map((i) => dates[photoId(photos[i])]);
  if (result.some((date) => date === undefined))
    return fail("Could not read some originals. Try sorting again.", 503);
  return reply({ dates: result });
}

export async function accessRequest(req: Request, raw: string, admin = false) {
  try {
    const requested = requireGalleryFolder(raw);
    if ((admin || req.method !== "GET") && !(await ready()))
      return fail(
        admin
          ? "Apply the GalleryAccess migration in Neon to enable PINs and selections."
          : "Gallery setup is pending.",
        503,
      );
    const query = new URL(req.url).searchParams;
    const media = req.method === "GET" && query.has("photo");
    const {index,state:permissions} = await indexFor(requested, media || query.has("since"), media && !admin && query.get("kind")!=="original");
    const slug = index.slug;
    if (admin && slug !== requested) return fail("Use the original project in the dashboard.", 404);
    const { project, photos } = index;
    const key = "pixora-" + digest(project).slice(0, 24);
    const token = new NextRequest(req.url, { headers: req.headers }).cookies.get(key)?.value;
    if (req.method === "GET") {
      const state = permissions ?? await read(project, media && !admin);
      const dates = { remainingMs:state.remainingMs, createdAt: index.gallery.createdAt, expiresAt: state.expiresAt, renewedAt: state.renewedAt };
      if (admin && query.has("metadata")) {
        const metadata = new Map<string, { bytes: number; date?: string }>();
        await uploadedKeys(slug, undefined, undefined, metadata);
        return reply({
          revision: index.revision,
          files: getAllPhotos(index.gallery).map((p) =>
            metadata.get(localKey(slug, p.original || p.display) ?? ""),
          ),
        });
      }
      if (admin) dates.createdAt = await creationDate(slug, index, state);
      if (admin && query.has("preview")) {
        const isClient = state.visibility !== "public" && query.get("preview") === "client";
        return reply({
          ...dates,
          revision: index.revision,
          legacy: false,
          download: false,
          ...selections(state, index, { role: isClient ? "client" : "guest" } as Session),
          gallery: visibleGallery(slug, index, state, isClient, true),
        });
      }
      if (admin)
        return reply({
          ...dates,
          ...selections(state, index),
          legacy:
            !state.visibility && index.legacy && !state.pins.guest && process.env.GALLERY_REQUIRE_PINS !== "true",
          revision: index.revision,
          ids: getAllPhotos(index.gallery).map(photoId),
        });
      if (expired(state)) return fail("Your gallery has expired.", 410);
      // Previously public projects stay viewable during the staged migration only.
      const legacy =
        !state.visibility && index.legacy && !state.pins.guest && process.env.GALLERY_REQUIRE_PINS !== "true";
      const isPublic = state.visibility === "public";
      const s =
        sessionFor(token, project, state) ??
        (legacy || isPublic ? ({ role: "guest", download: undefined } as Session) : undefined);
      if (!s)
        return state.pins.guest
          ? fail("Enter your client or guest PIN.", 401)
          : fail("The photographer hasn’t set up access yet.", 403);
      if (media) {
        const id = query.get("photo")!;
        const photo = photos.get(id);
        if (!photo || (s.role === "guest" && state.hidden.includes(id))) return fail("Unavailable", 404);
        const kind = query.get("kind");
        if (kind === "original" && !isPublic && (!state.pins.download || s.download !== state.versions.download))
          return fail("Download PIN required.", 403);
        const url =
          kind === "original"
            ? photo.original || photo.display
            : kind === "thumb"
              ? photo.thumb || photo.display
              : kind === "display"
                ? photo.display || photo.thumb
                : null;
        if (kind !== "original" && photo.original && url === photo.original)
          return fail("Preview unavailable", 404);
        const Key = localKey(slug, url);
        if (!Key) return fail("Unavailable", 404);
        if (kind === "original" && index.gallery.watermark?.enabled) {
          const object = await galleryStorage().send(new GetObjectCommand({ Bucket: galleryBucket, Key }));
          if (!object.Body) return fail("Unavailable", 404);
          return await markedDownload(await object.Body.transformToByteArray(), index.gallery.watermark);
        }
        const location = await getSignedUrl(
          galleryStorage(),
          new GetObjectCommand({ Bucket: galleryBucket, Key, ResponseCacheControl: "private, no-store" }),
          {
            expiresIn: state.expiresAt
              ? Math.max(1, Math.min(60, Math.floor((Date.parse(state.expiresAt) - Date.now()) / 1000)))
              : 60,
          },
        );
        return new Response(null, { status: 307, headers: { ...headers, location } });
      }
      dates.createdAt = await creationDate(slug, index, state);
      const revision = digest(
        JSON.stringify([project, index.revision, isPublic, s.role, s.role === "guest" ? state.hidden : []]),
      );
      return reply({
        ...dates,
        ...selections(state, index, s),
        legacy,
        revision,
        download: isPublic || (!!state.pins.download && s.download === state.versions.download),
        gallery:
          query.get("since") === revision ? undefined : visibleGallery(slug, index, state, s.role === "client"),
      });
    }
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      req.headers.get("sec-fetch-site") === "cross-site"
    )
      return fail("Invalid request.", 403);
    const b = (await req.json()) as Input;
    if (!b || typeof b.action !== "string") return fail("Invalid request.");
    if (admin && b.action === "capture-dates") {
      if (!Array.isArray(b.indices) || b.indices.length > 60) return fail("Invalid photo list.");
      if (b.revision !== index.revision) return fail("Gallery changed. Reload before sorting.", 409);
      return await readCaptureDates(slug, index, b.indices);
    }
    if (admin && b.action === "reveal") return reveal(await read(project), project, b.role);
    if (admin && b.action === "delete-selection") return change(project, async (state,tx) => {
      const position=state.albums.findIndex(a=>a.id===b.album);
      if(position<0)return fail("Personal event not found.",404);
      const [album]=state.albums.splice(position,1);
      const undo=await recoveryStore.stage({slug,title:index.gallery.coupleNames||index.gallery.projectName,
        kind:"Personal album",label:album.name},{project,index:position,album},{db:tx});
      return reply({ok:true,undo});
    });
    if (admin) return change(project, (state) => adminChange(state, project, b));
    if (b.action === "logout") {
      const res = reply({ ok: true });
      res.cookies.set(key, "", { maxAge: 0, path: "/api/galleries/" });
      return res;
    }
    const code = randomInt(100000, 1000000).toString();
    const result = await change(project, (state) => {
      if (expired(state)) return fail("Your gallery has expired.", 410);
      const isPublic = state.visibility === "public";
      if (isPublic && (b.action === "login" || b.action === "download")) return fail("No PIN required.");
      if (!isPublic && !state.pins.guest) return fail("Access not configured.", 403);
      const current = sessionFor(token, project, state);
      const s =
        current ??
        (isPublic && b.action === "send"
          ? ({
              id: randomUUID(),
              role: "guest",
              version: state.publicVersion!,
              expires: Date.now() + 86400000,
            } as Session)
          : undefined);
      if (b.action === "login" || b.action === "download") {
        if (b.action === "download" && !s) return fail("Sign in again.", 401);
        if (limited(state, b.action, 15)) return fail("Too many attempts. Try again in 10 minutes.", 429);
        const hash = sign("pin", project, String(b.pin).trim());
        if (b.action === "login") {
          const role = matches(state.pins.client!, hash)
            ? "client"
            : matches(state.pins.guest!, hash)
              ? "guest"
              : null;
          if (!role) return fail("Incorrect PIN.");
          state.limits.login.pop();
          return grant(
            project,
            { id: randomUUID(), role, version: state.versions[role]!, expires: Date.now() + 86400000 },
            key,
          );
        }
        if (!matches(state.pins.download!, hash)) return fail("Incorrect download PIN.");
        state.limits.download.pop();
        return grant(project, { ...s!, download: state.versions.download }, key);
      }
      if (!s) return fail("Sign in again.", 401);
      if (b.action === "send") {
        if (
          typeof b.email !== "string" ||
          b.email.length > 254 ||
          !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(b.email)
        )
          return fail("Enter a valid email.");
        for (const k in state.limits)
          if (!state.limits[k].some((t) => t > Date.now() - 600000)) delete state.limits[k];
        if (limited(state, "mail", 50) || limited(state, "mail-" + s.id, 3))
          return fail("Please wait before requesting another code.", 429);
        for (const id in state.codes) if (state.codes[id].until < Date.now()) delete state.codes[id];
        state.codes[s.id] = {
          email: b.email.toLowerCase(),
          hash: sign("otp", s.id, code),
          until: Date.now() + 600000,
          attempts: 0,
        };
        return current ? reply({ ok: true }) : grant(project, s, key);
      }
      if (b.action === "verify") {
        const otp = state.codes[s.id];
        if (
          !otp ||
          otp.until < Date.now() ||
          ++otp.attempts > 5 ||
          !matches(otp.hash, sign("otp", s.id, String(b.code)))
        )
          return fail("Invalid or expired code.");
        delete state.codes[s.id];
        return grant(project, { ...s, email: otp.email }, key);
      }
      const { ids, action, add } = b;
      if ((action === "hidden" || action === "favorites") && s.role !== "client")
        return fail("Access denied.", 403);
      if (
        !Array.isArray(ids) ||
        ids.length > 5000 ||
        ids.some((id) => !photos.has(id) || (s.role === "guest" && state.hidden.includes(id)))
      )
        return fail("Photo unavailable.");
      const selected = new Set(ids);
      const update = (prev: string[]) =>
        add ? [...new Set([...prev, ...ids])] : prev.filter((id) => !selected.has(id));
      if ((action === "favorites" || action === "hidden") && s.role === "client" && typeof add === "boolean")
        state[action] = update(state[action]);
      else if (action === "create" && s.email) {
        const name = typeof b.name === "string" && b.name.trim();
        if (!name || name.length > 80 || state.albums.filter((a) => a.email === s.email).length >= 50)
          return fail("Use a name up to 80 characters. Limit 50 events.");
        state.albums.push({ id: randomUUID(), name, email: s.email, photos: [...new Set(ids)] });
      } else if (action === "album" && s.email && typeof add === "boolean") {
        const album = state.albums.find((a) => a.id === b.album && a.email === s.email);
        if (!album) return fail("Event unavailable.", 403);
        album.photos = update(album.photos);
      } else return fail("Access denied.", 403);
      return reply(selections(state, index, s));
    });
    if (b.action === "send" && result.ok) {
      const sent = await getResend()?.emails.send({
        from: (isPetal() ? "Petal Stories" : "Roselanes by Jeev") + " <noreply@roselanesbyjeev.in>",
        to: b.email,
        subject: studioSubject("Your private event code"),
        text: "Enter " + code + " to open your personal events. This code expires in 10 minutes. Do not share it.",
      });
      if (!sent || sent.error) return fail("Unable to send the code. Try again later.", 503);
    }
    return result;
  } catch (error) {
    if (error instanceof GalleryProjectError) return fail(error.message, error.status);
    console.error("Gallery access failed", error instanceof Error ? error.name : "unknown");
    return fail("Unable to open gallery. Please try again.", 503);
  }
}
