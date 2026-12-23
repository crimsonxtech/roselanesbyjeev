import type { Album, Photo } from "@/components/pixora/lib/types";
import { HIGHLIGHTS_COLLECTION } from "./gallery-project";

export function isPlaceholderTab(name?: string) {
  return /^(photos|default)?$/i.test((name || "").trim());
}

export function hasGalleryTabs(album: Album) {
  return album.sections.some(section => !isPlaceholderTab(section.name));
}

export const gallerySorts = ["custom", "date", "oldest", "name", "recent", "size"] as const;
export type GallerySort = typeof gallerySorts[number];

export type Library = { albums?: Album[]; highlights?: Photo[]; allOrder?: string[] };
export type Location = { album: string; section: number; index: number; photo: Photo };
export function identity(p: Photo) {
  return p.original || p.display || p.thumb;
}
export function ordered<T>(items: T[], order: string[] | undefined, key: (item: T) => string) {
  const map = new Map<string, T>();
  for (const item of items) if (!map.has(key(item))) map.set(key(item), item);
  const out: T[] = [];
  for (const k of order ?? []) {
    const item = map.get(k);
    if (item) {
      out.push(item);
      map.delete(k);
    }
  }
  return out.concat([...map.values()]);
}
export function groups(g: Library): Album[] {
  return [
    ...(g.albums ?? []),
    ...(g.highlights?.length
      ? [{ id: HIGHLIGHTS_COLLECTION, name: "Highlights", sections: [{ name: "Highlights", photos: g.highlights }] }]
      : []),
  ];
}
export function libraryPhotos(g: Library, album?: string, section?: number): Location[] {
  const list = groups(g).filter((a) => album === undefined || a.id === album);
  const items = list.flatMap((a) =>
    a.sections.flatMap((s, i) =>
      section !== undefined && section !== i
        ? []
        : s.photos.map((photo, index) => ({ album: a.id, section: i, index, photo })),
    ),
  );
  if (section !== undefined) return items;
  return ordered(items, album === undefined ? g.allOrder : list[0]?.allOrder, (l) => identity(l.photo));
}

export function imageLabel(photo: Photo) {
  const filename = photo.originalFilename || identity(photo)?.split("?")[0].split("/").pop() || "";
  const id = photo.id || filename.replace(/\.[^.]+$/, "");
  const title = photo.name?.trim();
  return title && title.toLowerCase() !== "photo" && title !== id ? id + " · " + title : id;
}
