import { recoveryStore } from "./gallery-recovery";
import type { RecoveryEntry } from "./gallery-project";
import { mergeRecovery } from "./gallery-restore";
import { readDesign } from "./gallery-design";
import { validateWatermark } from "./gallery-watermark-server";
import {imageLabel,isPlaceholderTab,gallerySorts,groups,identity,libraryPhotos} from "./gallery-library";
import { studioPrefix } from "./studio-server";
import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { PIXORA_CONFIG } from "@/components/pixora/lib/config";
import type { Album, Gallery, Photo } from "@/components/pixora/lib/types";
import { projectSlug, isPhotoMime, PHOTO_FORMATS, isGalleryId, albumSlug, HIGHLIGHTS_COLLECTION, isGallerySegment, MAX_ALBUMS, MAX_PROJECT_PHOTOS, type GalleryEdit, type GalleryListItem } from "@/lib/gallery-project";
import {
  getPhotoUpload, assertUploadProject, galleryBucket, galleryPhoto, GalleryProjectError, galleryStorage, httpStatus, manifestKey,
  storagePrefix, uploadedKeys, validateAlbums,
} from "@/lib/gallery-project-r2";

type StoredGallery = Gallery & { ogImage?: string; deleted?: boolean; pendingRemoval?: string[]; recovery?: Record<string,string[]> };
type Snapshot = {
  slug: string;
  key: string;
  revision: string;
  gallery: StoredGallery;
  metadata: Record<string, string>;
};

function bad(message = "Invalid gallery change.") {
  return new GalleryProjectError(message);
}

function conflict() {
  return new GalleryProjectError("This gallery changed in another session. Reload it and try again.", 409);
}

export function requireGalleryFolder(slug: unknown) {
  if (!isGallerySegment(slug)) throw bad("Invalid gallery folder.");
  return slug;
}

function isManifest(gallery: unknown): gallery is StoredGallery {
  if (!gallery || typeof gallery !== "object") return false;
  const manifest = gallery as StoredGallery;
  if (manifest.deleted === true) return true;
  return typeof manifest.projectName === "string" && Array.isArray(manifest.albums ?? []) &&
    Array.isArray(manifest.highlights ?? []) && (manifest.albums ?? []).every((album) =>
      album && typeof album.id === "string" && Array.isArray(album.sections) &&
      album.sections.every((section) => section && Array.isArray(section.photos)),
    );
}

async function snapshot(slug: string, allowLink=false): Promise<Snapshot | null> {
  const keys = [...new Set([manifestKey(slug), storagePrefix(slug) + "gallery.json"])];
  for (const key of keys) {
    try {
      const response = await galleryStorage().send(new GetObjectCommand({ Bucket: galleryBucket, Key: key }));
      const gallery: unknown = JSON.parse(await response.Body!.transformToString());
      if (response.Metadata?.["gallery-link"] === "1") {
        const target = (gallery as {target?: string})?.target;
        if (!allowLink || !isGallerySegment(target) || target === slug) return null;
        const original = await snapshot(target);
        // Only links confirmed by the original manifest are active.
        return original?.gallery.links?.includes(slug) ? original : null;
      }
      if (!isManifest(gallery) || !response.ETag) throw bad("This folder has an invalid Pixora gallery file.");
      return { slug, key, gallery, revision: response.ETag, metadata: response.Metadata ?? {} };
    } catch (error) {
      if (httpStatus(error) !== 404) throw error;
    }
  }
  return null;
}

// Old uploads have no manifest until publish. Ignore unrelated R2 prefixes.
async function interruptedGallery(slug: string): Promise<GalleryListItem | null> {
  if (projectSlug(slug) !== slug) return null;
  const folders = new Set<string>();
  const prefix = storagePrefix(slug);
  for (const key of await uploadedKeys(slug)) {
    const parts = key.slice(prefix.length).split("/");
    const [folder, kind, name] = parts;
    if (parts.length !== 3 || kind !== "original" || !folder || albumSlug(folder) !== folder) continue;
    if (isGalleryId(name.split(".")[0]) && /^[^.]+\.(jpg|png|webp|tif)$/.test(name)) folders.add(folder);
  }
  return folders.size ? { slug, title: slug, interrupted: [...folders] } : null;
}

export async function listGalleries(cursor?: string) {
  const root = `${studioPrefix(PIXORA_CONFIG.PREFIX)}/`;
  const page = await galleryStorage().send(new ListObjectsV2Command({
    Bucket: galleryBucket, Prefix: root, Delimiter: "/", MaxKeys: 12, ContinuationToken: cursor,
  }));
  const items = await Promise.all((page.CommonPrefixes ?? []).map(async (entry): Promise<GalleryListItem | null> => {
    const slug = entry.Prefix?.slice(root.length, -1);
    if (!isGallerySegment(slug)) return null;
    const item = await snapshot(slug).catch((error) => {
      if (error instanceof SyntaxError || error instanceof GalleryProjectError && error.status === 400) return undefined;
      throw error;
    });
    if (item === null) return interruptedGallery(slug);
    if (!item || ["complete","trash"].includes(item.metadata["gallery-deleted"])) return null;
    return {
      slug, title: item.gallery.coupleNames || item.gallery.projectName || slug,
      cover: item.gallery.coverImage, albums: item.gallery.albums?.length ?? 0,
      photos: libraryPhotos(item.gallery).length, layout: item.gallery.layout,
      deleting: item.gallery.deleted === true,
    };
  }));
  return { items: items.filter((item): item is GalleryListItem => item !== null), cursor: page.NextContinuationToken };
}

function summary(item: Snapshot): GalleryEdit {
  return {
    revision: editRevision(item),
    design: item.gallery.design,
    sortBy:item.gallery.sortBy, highlightsSort:item.gallery.highlightsSort,
    layout:item.gallery.layout, links:item.gallery.links,
    allOrder:item.gallery.allOrder,
    name: item.gallery.coupleNames || item.gallery.projectName,
    cover: item.gallery.coverImage,
    watermark: item.gallery.watermark,
    coverFocus: item.gallery.coverFocus,
    albums: item.gallery.albums ?? [],
    highlights: item.gallery.highlights ?? [],
    cleanupPending: Boolean(item.gallery.pendingRemoval?.length),
  };
}

export async function requireGallery(slug: string, allowLink=false) {
  const item = await snapshot(slug,allowLink);
  if (!item || item.gallery.deleted) throw new GalleryProjectError("Gallery not found.", 404);
  return item;
}

export async function readGallery(slug: string) {
  return summary(await requireGallery(slug));
}

// Background cleanup changes internal reservations only. Keep the visible
// revision stable for an editor that has been open longer than five minutes.
export function editRevision(item:Snapshot) {
  return item.metadata["edit-revision"] || item.revision;
}

async function write(item: Snapshot, gallery: StoredGallery, metadata = item.metadata, cleanup=false): Promise<Snapshot> {
  metadata={...metadata};
  if(cleanup)metadata["edit-revision"]=editRevision(item);
  else delete metadata["edit-revision"];
  try {
    const result = await galleryStorage().send(new PutObjectCommand({
      Bucket: galleryBucket, Key: item.key, Body: JSON.stringify(gallery),
      ContentType: "application/json", CacheControl: "no-store", Metadata: metadata, IfMatch: item.revision,
    }));
    if (!result.ETag) throw Error("R2 did not return a revision.");
    return { ...item, gallery, revision: result.ETag, metadata };
  } catch (error) {
    if (httpStatus(error) === 412) throw conflict();
    throw error;
  }
}

export function localKey(slug: string, value: unknown) {
  if (typeof value !== "string" || !value) return;
  try {
    const url = new URL(value);
    const cdn = new URL(PIXORA_CONFIG.R2_BASE_URL);
    const prefix = cdn.pathname.replace(/\/$/, "") + "/";
    if (url.origin !== cdn.origin || !url.pathname.startsWith(prefix)) return;
    const key = decodeURIComponent(url.pathname.slice(prefix.length));
    if (key.startsWith(storagePrefix(slug))) return key;
  } catch {
    return;
  }
}

function photosOf(album: Album) {
  return album.sections.flatMap((section) => section.photos);
}

function photoUrls(photo: Photo) {
  return [photo.thumb, photo.display, photo.original];
}

function mediaKeys(slug: string, gallery: StoredGallery) {
  const albums = gallery.albums ?? [];
  const photos = [...albums.flatMap(photosOf), ...(gallery.highlights ?? [])];
  return new Set(
    [gallery.coverImage, gallery.ogImage, ...albums.flatMap((album) => [album.coverImage, album.thumbnail]),
      ...photos.flatMap(photoUrls)]
      .map((url) => localKey(slug, url)).filter((key): key is string => Boolean(key)),
  );
}

async function deleteObjects(keys: string[]) {
  for (let i = 0; i < keys.length; i += 1000) {
    const result = await galleryStorage().send(new DeleteObjectsCommand({
      Bucket: galleryBucket, Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
    }));
    if (result.Errors?.length) throw Error(`R2 could not delete ${result.Errors.length} objects.`);
  }
}

function updateCover(album: Album) {
  const photos = photosOf(album);
  album.photoCount = photos.length;
  if (album.coverImage && photos.some(photo => photo.display === album.coverImage)) return;
  delete album.coverFocus;
  album.thumbnail = photos[0]?.thumb;
  album.coverImage = photos[0]?.display;
}

function reorder<T, K>(entries: T[], order: unknown, key: (value: T, index: number) => K): T[] {
  const byKey = new Map(entries.map((entry, i) => [key(entry, i), entry]));
  if (!Array.isArray(order) || order.length !== entries.length || new Set(order).size !== entries.length ||
      byKey.size !== entries.length || order.some((id) => !byKey.has(id))) throw bad("Invalid arrangement.");
  return order.map((id) => byKey.get(id)!);
}

function validName(value: unknown, max = 90) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw bad("Enter a valid name.");
  return value.trim();
}

function validIndex(value: unknown, size: number) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value >= size) throw bad("This item no longer exists.");
  return value;
}

function galleryCover(gallery: StoredGallery, oldCover: ReadonlySet<string>) {
  if (!gallery.coverImage || oldCover.has(gallery.coverImage)) {
    delete gallery.coverFocus;
    gallery.coverImage = gallery.highlights?.[0]?.display || gallery.albums?.find((item) => item.coverImage)?.coverImage || "";
  }
  if (gallery.ogImage && oldCover.has(gallery.ogImage)) gallery.ogImage = gallery.coverImage;
}

// Indexes refer to the revision checked by editGallery. Only the manifest changes
// during transfers. The existing media cleanup protects all remaining references.
function organize(g:StoredGallery,b:Record<string,unknown>){
 const source=b.source,tab=b.tab;
 if(source!==undefined&&typeof source!=="string" || tab!==undefined&&(typeof tab!=="number"||source===undefined))throw bad();
 const albums=groups(g);
 const from=albums.find(a=>a.id===source);
 if(source!==undefined&&!from)throw bad();
 const list=libraryPhotos(g,source,tab);
 if(!Array.isArray(b.indices)||!b.indices.length||new Set(b.indices).size!==b.indices.length)throw bad();
 const picks=b.indices.map(i=>list[validIndex(i,list.length)].photo);
 const keys=new Set(picks.map(identity));
 if(b.mode==="order"){
   if(picks.length!==list.length)throw bad();
   const sortBy=gallerySorts.find(value=>value===b.sortBy) ?? "custom";
   if(from?.id===HIGHLIGHTS_COLLECTION)g.highlightsSort=sortBy;
   else if(tab===undefined)(from??g).sortBy=sortBy;
   else if(from?.sections[tab])from.sections[tab].sortBy=sortBy;
   if(tab!==undefined){
     if(!from?.sections[tab])throw bad();
     if(from.id===HIGHLIGHTS_COLLECTION)g.highlights=picks;
     else from.sections[tab].photos=picks;
   }else (from??g).allOrder=picks.map(identity);
   return;
 }
 let dest:Album|undefined;
 let target=0;
 if(b.mode==="move"||b.mode==="copy"){
   dest=albums.find(a=>a.id===b.destination);
   if(!dest||dest.id===HIGHLIGHTS_COLLECTION)throw bad();
   if(!dest.sections.length)dest.sections.push({name:"Photos",photos:[]});
   target=validIndex(b.target,dest.sections.length);
 }else if(b.mode!=="remove")throw bad();
 const changed=new Set<Album>();
 for(const a of albums){
   a.sections.forEach((section,i)=>{
     const inScope=(!from||from===a)&&(tab===undefined||tab===i);
     if((a===dest&&i===target)||(inScope&&b.mode!=="copy")){
       const next=section.photos.filter(p=>!keys.has(identity(p)));
       if(next.length!==section.photos.length){
         section.photos=next;
         if(a.id===HIGHLIGHTS_COLLECTION)g.highlights=next;
         changed.add(a);
       }
     }
   })
 }
 if(dest){
   const addedAt=new Date().toISOString();
   dest.sortBy="custom";
   dest.sections[target].sortBy="custom";
   dest.sections[target].photos.unshift(...picks.map(p=>({...p,addedAt})));
   dest.allOrder=[...keys,...libraryPhotos(g,dest.id).map(l=>identity(l.photo)).filter(k=>!keys.has(k))];
   changed.add(dest);
 }
 for(const a of changed){
   if(a.id===HIGHLIGHTS_COLLECTION)continue;
   updateCover(a);
   if(a.allOrder)a.allOrder=libraryPhotos(g,a.id).map(l=>identity(l.photo));
 }
 if(g.allOrder)g.allOrder=libraryPhotos(g).map(l=>identity(l.photo));
 const retained=new Set(libraryPhotos(g).map(l=>identity(l.photo)));
 const removed=picks.filter(p=>!retained.has(identity(p)));
 galleryCover(g,new Set(removed.map(p=>p.display)));
 return removed.flatMap(photoUrls);
}

function readFocus(value: unknown) {
  if (value === undefined) return undefined;
  const { x, y } = (value ?? {}) as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)
    || x < 0 || x > 100 || y < 0 || y > 100) throw bad("Invalid cover position.");
  return { x, y };
}

async function applyEdit(slug: string, gallery: StoredGallery, body: Record<string, unknown>) {
  const albums = gallery.albums ??= [];
  if (body.action === "link") {
    const link = projectSlug(body.link);
    if (!link || link === slug) throw bad("Choose a different gallery link.");
    const links = gallery.links ?? [];
    if (!links.includes(link)) {
      const taken = new GalleryProjectError("This gallery link is taken. Choose a different link.",409);
      const page = await galleryStorage().send(new ListObjectsV2Command({
        Bucket:galleryBucket,Prefix:storagePrefix(link),MaxKeys:1
      }));
      if (page.Contents?.length) {
        // A previous conditional manifest write may have lost a revision race.
        const existing = await galleryStorage().send(new GetObjectCommand({
          Bucket:galleryBucket,Key:manifestKey(link)
        })).catch(error=>{if(httpStatus(error)===404)throw taken;throw error});
        if(existing.Metadata?.["gallery-link"]!=="1" || JSON.parse(await existing.Body!.transformToString()).target!==slug)throw taken;
      } else {
        try {
          await galleryStorage().send(new PutObjectCommand({
            Bucket:galleryBucket,Key:manifestKey(link),IfNoneMatch:"*",Metadata:{"gallery-link":"1"},
            Body:JSON.stringify({target:slug}),ContentType:"application/json",CacheControl:"no-store"
          }));
        } catch(error){ if(httpStatus(error)===412)throw taken;throw error }
      }
    }
    gallery.links=[link,...links.filter(x=>x!==link)];
    return;
  }
  if (body.action === "layout") {
    if(body.layout!=="direct" && body.layout!=="albums")throw bad();
    if(body.layout==="albums" && albums.length<=1){
      const name=validName(body.name);
      const id=albumSlug(name);
      if(!id)throw bad("Choose a valid event name.");
      if(albums.length)albums[0].name=name;
      else albums.push({id,name,sections:[{name:"Photos",photos:gallery.highlights??[]}]});
    }
    gallery.layout=body.layout;
    return;
  }
  if (body.action === "design") {
    if (body.design === null) delete gallery.design;
    else {
      const design=readDesign(body.design);
      if(!design)throw bad("Invalid design settings.");
      gallery.design=design;
    }
    return;
  }
  if (body.action === "watermark") {
    try {
      gallery.watermark = await validateWatermark(body.watermark);
    } catch {
      throw bad("Check the watermark settings and use a visible PNG or SVG logo.");
    }
    return;
  }
  if (body.action === "set-cover-focus") {
    const target = body.scope === "gallery" ? gallery :
      body.scope === "album" ? albums.find(a => a.id === body.album) : undefined;
    if (!target?.coverImage) throw bad("Choose a cover first.");
    target.coverFocus = readFocus(body.focus);
    return;
  }
  if (body.action === "organize") {
    // Older dashboards send a generic removal without an explicit deletion choice.
    if (body.mode === "remove" && body.tab !== undefined && body.source !== HIGHLIGHTS_COLLECTION) {
      body = { action:"tab-photos", mode:"detach", album:body.source, section:body.tab,
        indices:body.indices, deleteTab:false };
    } else return organize(gallery, body);
  }
  if (body.action === "rename") {
    const name = validName(body.name);
    gallery.coupleNames = name;
    return;
  }
  if (body.action === "add-album") {
    const name = validName(body.name);
    const id = albumSlug(name);
    if (!id || albums.some((item) => item.id === id || albumSlug(item.name) === id)) throw bad("Choose a unique event name.");
    if (albums.length >= MAX_ALBUMS) throw bad(`A gallery can have up to ${MAX_ALBUMS} events.`);
    albums.push({ id, name, sections: [{ name: "Photos", photos: [] }] });
    return;
  }
  if (body.action === "order-albums") {
    gallery.albums = reorder(albums, body.order, (album) => album.id);
    return;
  }

  const highlights = body.album === HIGHLIGHTS_COLLECTION;
  const albumIndex = albums.findIndex((item) => item.id === body.album);
  if (albumIndex < 0 && !highlights) throw bad("This event no longer exists.");
  const album = highlights ? {
    id: HIGHLIGHTS_COLLECTION, name: "Highlights", thumbnail: undefined, coverImage: undefined,
    sections: [{ name: "Highlights", photos: gallery.highlights ??= [] }],
  } satisfies Album : albums[albumIndex];
  if (highlights && (body.action === "rename-album" || body.action === "delete-album")) throw bad();

  if (body.action === "tab-photos") {
    if (highlights || !Array.isArray(body.indices) || typeof body.deleteTab !== "boolean") throw bad();
    const i = validIndex(body.section, album.sections.length);
    const section = album.sections[i];
    if (isPlaceholderTab(section.name)) throw bad();
    const selected = new Set(body.indices.map(index => identity(section.photos[validIndex(index, section.photos.length)])));
    if (body.deleteTab && section.photos.some(photo => !selected.has(identity(photo)))) throw bad();
    const all = libraryPhotos(gallery, album.id);
    let removed: ReturnType<typeof organize>;
    if (body.mode === "detach") {
      // Preserve the current All sequence even when the last reference moves to the base section.
      album.allOrder ??= all.map(entry => identity(entry.photo));
      const picked = section.photos.filter(photo => selected.has(identity(photo)));
      section.photos = section.photos.filter(photo => !selected.has(identity(photo)));
      const retained = new Set(libraryPhotos(gallery, album.id).map(entry => identity(entry.photo)));
      let base = album.sections.find(s => isPlaceholderTab(s.name));
      for (const photo of picked) {
        if (retained.has(identity(photo))) continue;
        if (!base) {
          base = {name:"Photos", photos:[]};
          album.sections.push(base);
        }
        base.photos.push(photo);
        retained.add(identity(photo));
      }
    } else if (body.mode === "delete" && selected.size) {
      const indices = all.flatMap((entry, index) => selected.has(identity(entry.photo)) ? [index] : []);
      removed = organize(gallery, {mode:"remove", source:album.id, indices});
    } else throw bad();
    if (body.deleteTab) {
      album.sections.splice(i, 1);
      if (!album.sections.length) album.sections.push({name:"Photos",photos:[]});
    }
    return removed;
  }
  if (body.action === "rename-album") {
    const name = validName(body.name);
    if (!albumSlug(name) || albums.some((item) => item !== album && albumSlug(item.name) === albumSlug(name))) {
      throw bad("Choose a unique event name.");
    }
    album.name = name;
    return;
  }
  if (body.action === "delete-album") {
    albums.splice(albumIndex, 1);
    galleryCover(gallery, new Set([album.coverImage, ...photosOf(album).map((photo) => photo.display)].filter((url): url is string => Boolean(url))));
    return [album.coverImage, album.thumbnail, ...photosOf(album).flatMap(photoUrls)];
  }
  if (!highlights && (body.action === "add-tab" || body.action === "rename-tab")) {
    const name = validName(body.name);
    if (isPlaceholderTab(name) || name.toLowerCase() === "all") throw bad("Choose a tab name other than All, Photos or Default.");
    const current = body.action === "rename-tab" ? validIndex(body.section, album.sections.length) : -1;
    if (album.sections.some((tab, i) => i !== current && tab.name?.toLowerCase() === name.toLowerCase()))
      throw bad("Choose a different tab name.");
    if (current >= 0) album.sections[current].name = name;
    else album.sections.push({ name, photos: [] });
    return;
  }
  if (!highlights && (body.action === "delete-tab" || body.action === "move-tab" || body.action === "move-photo")) {
    const from = validIndex(body.section, album.sections.length);
    const tab = album.sections[from];
    if (body.action === "delete-tab") {
      if(album.sections.length<2)throw bad("Keep one tab in each event.");
      if(tab.photos.length){
        const target=validIndex(body.target,album.sections.length);
        if(target===from)throw bad();
        organize(gallery,{mode:"move",source:album.id,tab:from,indices:tab.photos.map((_,i)=>i),destination:album.id,target});
      }
      album.sections.splice(from, 1);
    } else {
      const to = validIndex(body.target, album.sections.length);
      if (from === to) throw bad();
      if (body.action === "move-tab") album.sections.splice(to, 0, ...album.sections.splice(from, 1));
      else album.sections[to].photos.unshift(...tab.photos.splice(validIndex(body.index, tab.photos.length), 1));
    }
    return;
  }
  if (body.action === "add-photos") {
    const [{ photos }] = validateAlbums([{ name: "Photos", photos: body.photos }]);
    const all = albums.flatMap(photosOf).concat(gallery.highlights ?? []);
    if (new Set(all.map(identity)).size + photos.length > MAX_PROJECT_PHOTOS) throw bad(`A gallery can have up to ${MAX_PROJECT_PHOTOS} photos.`);
    const ids = new Set(all.map((photo) => photo.id));
    if (photos.some((photo) => ids.has(photo.id))) throw bad("These photos are already in this gallery.");
    const folder = highlights ? "highlights" : album.id;
    const available = await uploadedKeys(slug, folder);
    const inserted = photos.map((photo) => galleryPhoto(slug, folder, photo, available));
    const pending = reserved(gallery);
    if (inserted.some((photo) => photoUrls(photo).some((url) => pending.has(localKey(slug, url) ?? "")))) {
      throw bad("A deleted photo cannot be reused. Select the files again to upload new copies.");
    }
    const index = body.section === undefined ? 0 : validIndex(body.section, album.sections.length);
    const section = album.sections[index] ?? { name: "Photos", photos: [] };
    if (!album.sections[index]) album.sections.push(section);
    section.photos.push(...inserted.map(p=>({...p,addedAt:new Date().toISOString()})));

    if (!highlights) updateCover(album);
    galleryCover(gallery, new Set());
    return;
  }

  const section = album.sections[validIndex(body.section, album.sections.length)];
  if (body.action === "set-cover") {
    const photo = section.photos[validIndex(body.index, section.photos.length)];
    if (!photo.display) throw bad("This photo has no display image.");
    if (body.scope === "gallery") {
      gallery.coverFocus = readFocus(body.focus);
      gallery.coverImage = photo.display;
      gallery.ogImage = photo.display;
    } else if (body.scope === "album" && !highlights) {
      albums[albumIndex].coverFocus = readFocus(body.focus);
      album.coverImage = photo.display;
      album.thumbnail = photo.thumb || photo.display;
    } else throw bad("Choose an event.");
    return;
  }
  if (body.action === "order-photos") {
    if (highlights) {
      gallery.highlights = reorder(section.photos, body.order, (_, index) => index);

      return;
    }
    section.photos = reorder(section.photos, body.order, (_, index) => index);
  } else if (body.action === "rename-photo") {
    section.photos[validIndex(body.index, section.photos.length)].name = validName(body.name, 255);
    return;
  } else if (body.action === "delete-photo") {
    const [photo] = section.photos.splice(validIndex(body.index, section.photos.length), 1);
    if (!highlights) {
      if (photo.display === album.coverImage || photo.thumb === album.thumbnail) updateCover(album);
      else album.photoCount = photosOf(album).length;
    }
    galleryCover(gallery, new Set([photo.display]));
    return photoUrls(photo);
  } else {
    throw bad();
  }
  updateCover(album);
  galleryCover(gallery, new Set());
}

function reserved(gallery?: StoredGallery) {
  return new Set([...(gallery?.pendingRemoval ?? []), ...Object.values(gallery?.recovery ?? {}).flat()]);
}

async function stageDeletion(
  item: Snapshot,
  updated: StoredGallery,
  kind: RecoveryEntry["kind"],
  label: string,
  removed: string[],
) {
  // Partial restores need album positions, changed content and covers only.
  // Avoid copying unrelated album data or the logo for each deletion.
  function snapshotForUndo(g: StoredGallery, other: StoredGallery) {
    if (kind === "Gallery") return g;
    const byId = new Map(other.albums?.map((a) => [a.id, a]));
    return {
      coverImage: g.coverImage,
      coverFocus: g.coverFocus,
      ogImage: g.ogImage,
      allOrder: g.allOrder,
      highlights: JSON.stringify(g.highlights) === JSON.stringify(other.highlights) ? undefined : g.highlights,
      albums: g.albums?.map((a) => (JSON.stringify(a) === JSON.stringify(byId.get(a.id)) ? { id: a.id } : a)),
    };
  }
  const entry = await recoveryStore.stage(
    { slug: item.slug, title: summary(item).name, label, kind },
    {
      before: snapshotForUndo(item.gallery, updated),
      after: snapshotForUndo(updated, item.gallery),
      metadata: item.metadata,
    },
    { project: storagePrefix(item.slug) + (item.metadata["project-id"] || "legacy") },
  );
  updated.recovery = { ...updated.recovery, [entry.id]: removed };
  try {
    const metadata = kind === "Gallery" ? { ...item.metadata, "gallery-deleted": "trash" } : item.metadata;
    return { saved: await write(item, updated, metadata), entry };
  } catch (error) {
    // A network timeout may have occurred after R2 committed the write.
    if (error instanceof GalleryProjectError && error.status === 409) await recoveryStore.cancel(entry.id);
    throw error;
  }
}

export async function editGallery(slug: string, body: Record<string, unknown>) {
  let item = await requireGallery(slug);
  if (editRevision(item) !== body.revision) throw conflict();
  let undo: RecoveryEntry | undefined;
  if (body.action !== "cleanup") {
    const updated = structuredClone(item.gallery);
    const candidates = await applyEdit(slug, updated, body);
    const isTab = body.action === "delete-tab" || (body.action === "tab-photos" && body.deleteTab === true);
    const isAlbum = body.action === "delete-album";
    if (
      isAlbum ||
      isTab ||
      body.action === "delete-photo" ||
      (body.action === "organize" && body.mode === "remove") ||
      (body.action === "tab-photos" && body.mode === "delete")
    ) {
      const after = mediaKeys(slug, updated);
      const removed = [...mediaKeys(slug, item.gallery)].filter((key) => !after.has(key));
      const album = item.gallery.albums?.find((a) => a.id === (body.album ?? body.source));
      const count = Array.isArray(body.indices) ? body.indices.length : 1;
      const single =
        count === 1 && !isAlbum && !isTab
          ? body.action === "organize"
            ? libraryPhotos(item.gallery, body.source as string | undefined, body.tab as number | undefined)[
                Number((body.indices as number[])[0])
              ]?.photo
            : album?.sections[Number(body.section)]?.photos[Number(body.index ?? (body.indices as number[])?.[0])]
          : undefined;
      const label = isAlbum
        ? album!.name
        : isTab
          ? album!.sections[Number(body.section)].name
          : ((single && imageLabel(single)) || count + " photo" + (count === 1 ? "" : "s")) +
            (album ? " · " + album.name : "");
      const result = await stageDeletion(
        item,
        updated,
        isAlbum ? "Album" : isTab ? "Tab" : "Photos",
        label,
        removed,
      );
      item = result.saved;
      undo = result.entry;
    } else {
      if (candidates?.length) throw bad("Unexpected file removal.");
      item = await write(item, updated);
    }
  }

  if (item.gallery.pendingRemoval?.length) {
    try {
      const active = mediaKeys(slug, item.gallery);
      await deleteObjects(
        item.gallery.pendingRemoval.filter(
          (key) =>
            key.startsWith(storagePrefix(slug)) &&
            !active.has(key) &&
            key !== item.key &&
            key !== manifestKey(slug) &&
            key !== storagePrefix(slug) + "gallery.json",
        ),
      );
      const { pendingRemoval: _, ...clean } = item.gallery;
      item = await write(item, clean);
    } catch (error) {
      console.error("Could not finish deleting removed gallery media", error);
    }
  }
  return { ...summary(item), undo };
}

export async function deleteGallery(slug: string, revision: unknown) {
  const item = await snapshot(slug);
  if (!item) throw new GalleryProjectError("Gallery not found.", 404);
  if (item.metadata["gallery-deleted"] === "complete") return { deleted: true };
  if (item.gallery.deleted) {
    if (item.metadata["gallery-deleted"] !== "pending") throw conflict();
    return purgeProject(item);
  }
  if (editRevision(item) !== revision) throw conflict();
  const { entry } = await stageDeletion(
    item,
    { projectName: item.gallery.projectName, coverImage: "", deleted: true },
    "Gallery",
    summary(item).name,
    [],
  );
  return { deleted: true, undo: entry };
}

export async function applyRecovery(
  entry: RecoveryEntry,
  data: { before: StoredGallery; after: StoredGallery; metadata: Snapshot["metadata"] },
  restore: boolean,
) {
  const item = await snapshot(requireGalleryFolder(entry.slug));
  if (!item || item.metadata["project-id"] !== data.metadata["project-id"]) {
    if (restore) throw conflict();
    return;
  }
  const project = storagePrefix(item.slug) + (item.metadata["project-id"] || "legacy");
  if (item.metadata["gallery-deleted"] === "complete") return entry.kind === "Gallery" ? project : undefined;
  if (item.gallery.deleted && entry.kind !== "Gallery")
    throw new GalleryProjectError("Restore the gallery first.", 409);
  const keys = item.gallery.recovery?.[entry.id];
  if (!keys) {
    if (restore) throw new GalleryProjectError("This change is no longer pending.", 409);
    return;
  }
  if (entry.kind === "Gallery") {
    if (!item.gallery.deleted || item.metadata["gallery-deleted"] !== "trash") throw conflict();
    if (restore) await write(item, data.before, data.metadata);
    else {
      await purgeProject(item);
      return project;
    }
    return;
  }
  const updated = structuredClone(item.gallery);
  delete updated.recovery![entry.id];
  if (!Object.keys(updated.recovery!).length) delete updated.recovery;
  if (restore) {
    mergeRecovery(updated, data.before, data.after);
  } else {
    const active = mediaKeys(item.slug, updated);
    // A shared photo may have been restored and deleted a second time
    // since this entry was created. Honour the newer recovery window.
    for (const key of reserved(updated)) active.add(key);
    await deleteObjects(
      keys.filter(
        (k) =>
          k.startsWith(storagePrefix(item.slug)) &&
          !active.has(k) &&
          k !== item.key &&
          k !== manifestKey(item.slug) &&
          k !== storagePrefix(item.slug) + "gallery.json",
      ),
    );
  }
  await write(item, updated, item.metadata, !restore);
}

async function purgeProject(item:Snapshot) {
  const {slug}=item;
  const keys = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await galleryStorage().send(new ListObjectsV2Command({
      Bucket: galleryBucket, Prefix: storagePrefix(slug), ContinuationToken: cursor,
    }));
    for (const entry of page.Contents ?? []) {
      if (entry.Key?.startsWith(storagePrefix(slug)) && entry.Key !== item.key) keys.add(entry.Key);
    }
    cursor = page.NextContinuationToken;
  } while (cursor);
  await deleteObjects([...keys]);
  await write(item, {projectName:"Deleted gallery",coverImage:"",deleted:true}, { ...item.metadata, "gallery-deleted": "complete" });
  return { deleted: true };
}

// Only offer unreferenced originals from the requested gallery folder.
// Never restore deleted photos awaiting cleanup or publish on a scan.
export async function unlinkedPhotos(body: Record<string, unknown>) {
  const { project, keys, existing } = getPhotoUpload({
    ...body, id: "00000000-0000-4000-8000-000000000000", type: "image/jpeg",
  });
  await assertUploadProject(project, existing);
  const gallery = existing ? (await requireGallery(project)).gallery : undefined;
  const folder = keys.original.slice(storagePrefix(project).length).split("/")[0];
  const prefix = storagePrefix(project) + folder + "/original/";
  const linked = gallery ? mediaKeys(project, gallery) : new Set<string>();
  const excluded = reserved(gallery);
  const photos = [];
  const originals = new Map<string, { bytes: number; etag?: string }>();
  const keysInAlbum = await uploadedKeys(project, folder, originals);
  for (const key of keysInAlbum) {
    if (!key.startsWith(prefix) || linked.has(key) || excluded.has(key)) continue;
    const name = key.slice(prefix.length);
    const [id, ext, extra] = name.split(".");
    const type = Object.keys(PHOTO_FORMATS).find((mime) => isPhotoMime(mime) && PHOTO_FORMATS[mime] === ext);
    if (!type || !isGalleryId(id) || extra !== undefined) continue;
    const thumb = storagePrefix(project) + folder + "/thumb/" + id + ".webp";
    const preview = keysInAlbum.has(thumb)
      ? PIXORA_CONFIG.R2_BASE_URL + "/" + thumb.split("/").map(encodeURIComponent).join("/")
      : undefined;
    const complete = !!preview && keysInAlbum.has(storagePrefix(project) + folder + "/display/" + id + ".webp");
    photos.push({ id, name, type, preview, complete, ...originals.get(key) });
  }
  return { photos };
}
