"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ImageIcon } from "lucide-react";
import { PhotoPreview } from "./photo-preview";
import { galleryEndpoint, request } from "./gallery-upload";
import type { GalleryListItem } from "@/lib/gallery-project";
import { consoleUrl } from "./console-links";

export function ProjectCard({ item, opening = false }: { item: GalleryListItem; opening?: boolean }) {
  return (
    <>
      <span className="project-picture">
        {item.cover ? (
          <PhotoPreview src={item.cover} alt="" loading="lazy" className="object-cover" />
        ) : (
          <ImageIcon size={30} />
        )}
      </span>
      <span className="project-caption">
        <span className="truncate">
          <strong className="block truncate">{item.title}</strong>
          <small>
            {opening
              ? "Opening…"
              : (item.photos !== undefined ? item.photos.toLocaleString("en-IN") + " photos · " : "") +
                (item.layout === "direct" || (!item.layout && item.albums === 1)
                  ? "Direct gallery"
                  : item.albums + (item.albums === 1 ? " event" : " events"))}
          </small>
        </span>
        <ArrowUpRight size={17} />
      </span>
    </>
  );
}
export function FeaturedProjects({ petal }: { petal: boolean }) {
  const [items, set] = useState<GalleryListItem[]>(),
    [failed, error] = useState(false);
  useEffect(() => {
    let canceled = false;
    request<{ items: GalleryListItem[] }>(galleryEndpoint, "GET", undefined, petal)
      .then((r) => {
        if (!canceled) set(r.items.filter((i) => !i.deleting && !i.interrupted).slice(0, 3));
      })
      .catch(() => {
        if (!canceled) error(true);
      });
    return () => {
      canceled = true;
    };
  }, [petal]);
  if (failed) return <p className="muted">Couldn’t load projects. Open Projects to retry.</p>;
  if (!items)
    return (
      <p role="status" className="muted">
        Loading projects…
      </p>
    );
  if (!items.length)
    return (
      <Link className="empty-library" href={consoleUrl(petal, "gallery", { create: "1" })}>
        <ImageIcon />
        Create a project to share your first gallery
      </Link>
    );
  return (
    <div className="project-grid featured">
      {items.map((item) => (
        <Link
          key={item.slug}
          className="project-card"
          href={consoleUrl(petal, "gallery", { project: item.slug })}
          prefetch={false}
        >
          <ProjectCard item={item} />
        </Link>
      ))}
    </div>
  );
}
