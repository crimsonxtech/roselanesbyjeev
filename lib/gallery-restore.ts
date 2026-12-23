import type { Gallery, Photo } from "@/components/pixora/lib/types";
import { identity } from "./gallery-library";
import { GalleryProjectError } from "./gallery-project-r2";

// Insert missing entries next to their nearest surviving neighbour without
// resetting a later sort or bringing back items deleted by another action.
function insert<T>(current: T[], before: T[], missing: T[], key: (x: T) => string) {
  const present = new Set(current.map(key));
  const add = new Set(missing.map(key));
  const ahead = new Map<string, T[]>();
  let batch: T[] = [];
  for (const entry of before) {
    const k = key(entry);
    if (present.has(k)) {
      if (batch.length) ahead.set(k, batch);
      batch = [];
    } else if (add.has(k)) batch.push(entry);
  }
  return current.flatMap((x) => [...(ahead.get(key(x)) ?? []), x]).concat(batch);
}

function lost<T>(before: T[], after: T[], key: (x: T) => string) {
  const retained = new Set(after.map(key));
  return before.filter((item) => !retained.has(key(item)));
}
function order(current: string[] | undefined, before: string[] | undefined, after: string[] | undefined) {
  if (!before) return current;
  const id = (x: string) => x;
  return insert(current ?? [], before, lost(before, after ?? [], id), id);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function collision(name: string) {
  return new GalleryProjectError(
    "Restore the original " + name + " first or rename the conflicting item, then try again.",
    409,
  );
}
type Manifest = Gallery & { ogImage?: string };
export function mergeRecovery(current: Manifest, before: Manifest, after: Manifest) {
  const now = (current.albums ??= []);
  const previous = before.albums ?? [];
  const other = after.albums ?? [];
  const albums = lost(previous, other, (a) => a.id);
  if (albums.some((a) => now.some((n) => n.id === a.id || n.name === a.name))) throw collision("album");
  current.albums = insert(now, previous, albums, (a) => a.id);
  for (const old of previous) {
    const next = other.find((a) => a.id === old.id);
    if (!next || same(next, old)) continue;
    const album = now.find((a) => a.id === old.id);
    if (!album) throw collision("album");
    if (same(album, next)) {
      current.albums[current.albums.indexOf(album)] = old;
      continue;
    }
    const removed = lost(old.sections, next.sections, (s) => s.name);
    if (removed.some((s) => album.sections.some((t) => t.name === s.name))) throw collision("tab");
    album.sections = insert(album.sections, old.sections, removed, (s) => s.name);
    for (const sec of old.sections) {
      const then = next.sections.find((s) => s.name === sec.name);
      if (!then) continue;
      const missing = lost(sec.photos, then.photos, identity);
      if (!missing.length) continue;
      const target = album.sections.find((s) => s.name === sec.name);
      if (!target) throw collision("tab");
      target.photos = insert(target.photos, sec.photos, missing, identity);
    }
    // Undo transfers to the implicit Photos section when a whole tab was removed.
    for (const sec of next.sections) {
      const then = old.sections.find((s) => s.name === sec.name);
      const moved = new Set(lost(sec.photos, then?.photos ?? [], identity).map(identity));
      const target = album.sections.find((s) => s.name === sec.name);
      if (target && moved.size) target.photos = target.photos.filter((p) => !moved.has(identity(p)));
    }
    album.allOrder = order(album.allOrder, old.allOrder, next.allOrder);
    album.photoCount = album.sections.reduce((sum, s) => sum + s.photos.length, 0);
    if (album.coverImage === next.coverImage && same(album.coverFocus, next.coverFocus)) {
      album.coverImage = old.coverImage;
      album.thumbnail = old.thumbnail;
      album.coverFocus = old.coverFocus;
    }
  }
  const highlights = lost<Photo>(before.highlights ?? [], after.highlights ?? [], identity);
  if (highlights.length)
    current.highlights = insert(current.highlights ?? [], before.highlights!, highlights, identity);
  current.allOrder = order(current.allOrder, before.allOrder, after.allOrder);
  if (current.coverImage === after.coverImage && same(current.coverFocus, after.coverFocus)) {
    current.coverImage = before.coverImage;
    current.coverFocus = before.coverFocus;
    current.ogImage = before.ogImage;
  }
}
