"use client";
import { PhotoPreview } from "./photo-preview";

import { ArrowLeft, ExternalLink, ImageIcon, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import type { GalleryEdit, GalleryListItem, GalleryOperation } from "@/lib/gallery-project";
import { GalleryProjectCreator } from "./gallery-project-creator";
import { GalleryProjectEditor } from "./gallery-project-editor";
import { errorText, galleryControl, galleryEndpoint, galleryPrimary, request } from "./gallery-upload";

type Listing = { items: GalleryListItem[]; cursor?: string };

export function GalleryProjects({ origin }: { origin: string }) {
  const [listing, setListing] = useState<Listing>({ items: [] });
  const [active, setActive] = useState<{ slug: string; gallery: GalleryEdit } | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [label, setLabel] = useState("");
  const [pendingDelete, setPendingDelete] = useState("");
  const [editorBusy, setEditorBusy] = useState(false);

  useEffect(() => {
    let disposed = false;
    request<Listing>(galleryEndpoint).then((result) => {
      if (!disposed) setListing(result);
    }).catch((error) => {
      if (!disposed) setError(errorText(error));
    }).finally(() => {
      if (!disposed) setLoading(false);
    });
    return () => { disposed = true; };
  }, []);

  async function loadList(cursor?: string) {
    setLoading(true);
    setError("");
    try {
      const next = await request<Listing>(cursor ? `${galleryEndpoint}?cursor=${encodeURIComponent(cursor)}` : galleryEndpoint);
      setListing((previous) => cursor ? {
        ...next, items: [...new Map([...previous.items, ...next.items].map((item) => [item.slug, item])).values()],
      } : next);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setLoading(false);
    }
  }

  async function openGallery(slug: string) {
    setLabel(slug);
    setCopied(false);
    setError("");
    try {
      const gallery = await request<GalleryEdit>(`${galleryEndpoint}/${encodeURIComponent(slug)}`);
      setCreating(false);
      setActive({ slug, gallery });
    } catch (error) {
      setError(errorText(error));
    } finally {
      setLabel("");
    }
  }

  async function change(operation: GalleryOperation) {
    if (!active) throw new Error("Open a gallery first.");
    const gallery = await request<GalleryEdit>(`${galleryEndpoint}/${encodeURIComponent(active.slug)}`, "PATCH", {
      revision: active.gallery.revision, ...operation,
    });
    setActive({ slug: active.slug, gallery });
    setListing((previous) => ({
      ...previous, items: previous.items.map((item) => item.slug === active.slug ? {
        ...item, title: gallery.name, cover: gallery.cover, albums: gallery.albums.length,
      } : item),
    }));
  }

  async function removeGallery(slug: string, title: string, revision?: string) {
    if (!window.confirm(`Delete “${title}” and all its photos from cloud storage?`)) return;
    setError("");
    setPendingDelete(slug);
    try {
      await request(`${galleryEndpoint}/${encodeURIComponent(slug)}`, "DELETE", { revision });
      if (active?.slug === slug) setActive(null);
      setListing((current) => ({ ...current, items: current.items.filter((item) => item.slug !== slug) }));
    } catch (error) {
      await loadList();
      setError(errorText(error));
    } finally {
      setPendingDelete("");
    }
  }

  async function finishCreate(path: string) {
    await Promise.all([loadList(), openGallery(decodeURIComponent(path.slice(1)))]);
  }

  async function copyLink() {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(new URL(`/${encodeURIComponent(active.slug)}`, origin).href);
      setCopied(true);
    } catch {
      setError("Could not copy the link. Open the gallery to copy its address.");
    }
  }

  const busy = editorBusy || Boolean(label || pendingDelete);

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Client galleries</h1>
        <button type="button" disabled={busy || creating} className={`${galleryPrimary} inline-flex items-center gap-2`}
          onClick={() => { setCreating(true); setActive(null); setError(""); }}>
          <Plus className="size-4" aria-hidden="true" /> Create Project
        </button>
      </header>
      {error && <p role="alert" className="rounded-md border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">{error}</p>}

      {creating ? (
        <div className="space-y-4">
          <button type="button" className={`${galleryControl} inline-flex items-center gap-2`}
            disabled={busy} onClick={() => { if (window.confirm("Close this project draft? Unpublished changes in this form will be lost.")) setCreating(false); }}>
            <ArrowLeft className="size-4" aria-hidden="true" /> All galleries
          </button>
          <GalleryProjectCreator onPublished={finishCreate} onBusy={setEditorBusy} />
        </div>
      ) : (
        <div className="grid min-h-[64vh] gap-5 xl:grid-cols-[18rem_minmax(0,1fr)]">
          <aside aria-label="Published galleries" className="min-w-0 rounded-xl border border-neutral-800 bg-neutral-900/40 p-3">
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold">Published projects</h2>
              <button type="button" onClick={() => loadList()} disabled={loading || busy} className="rounded px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-800 disabled:opacity-50">Refresh</button>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2 xl:max-h-[68vh] xl:grid-cols-1 xl:overflow-y-auto">
              {listing.items.map((item) => (
                <li key={item.slug}>
                  {item.deleting ? (
                    <div className="flex items-center justify-between gap-2 rounded-md bg-neutral-900 p-2">
                      <span className="truncate text-sm">{item.title}</span>
                      <button type="button" className={galleryControl} disabled={busy} onClick={() => removeGallery(item.slug, item.title)}>Retry deletion</button>
                    </div>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => openGallery(item.slug)}
                      aria-current={active?.slug === item.slug ? "true" : undefined}
                      className={`flex w-full min-w-0 items-center gap-3 rounded-lg border p-2 text-left hover:bg-neutral-800 disabled:opacity-60 ${active?.slug === item.slug ? "border-neutral-500 bg-neutral-800" : "border-transparent"}`}>
                      {item.cover ? <PhotoPreview src={item.cover} alt="" loading="lazy" className="size-12 shrink-0 rounded-md object-cover" /> :
                        <span className="grid size-12 shrink-0 place-items-center rounded-md bg-neutral-800"><ImageIcon className="size-5 text-neutral-500" aria-hidden="true" /></span>}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{item.title}</span>
                        <span className="block truncate text-xs text-neutral-400">{item.albums} {item.albums === 1 ? "album" : "albums"}</span>
                      </span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {loading && <p role="status" className="p-2 text-sm text-neutral-400">Loading galleries…</p>}
            {!loading && !listing.items.length && !listing.cursor && <p className="p-2 text-sm text-neutral-400">No published galleries yet.</p>}
            {listing.cursor && <button type="button" disabled={loading || busy} onClick={() => loadList(listing.cursor)} className={`${galleryControl} mt-3 w-full`}>Load more</button>}
          </aside>

          <div className="min-w-0 space-y-4">
            {label && <p role="status" className="text-sm text-neutral-400">Opening gallery…</p>}
            {active ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`${origin}/${encodeURIComponent(active.slug)}`} className={`${galleryControl} inline-flex items-center gap-2`} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-4" aria-hidden="true" /> View gallery
                  </a>
                  <button type="button" className={galleryControl} onClick={copyLink}>{copied ? "Link copied" : "Copy link"}</button>
                  <button type="button" className={galleryControl} disabled={busy} onClick={() => openGallery(active.slug)}>Reload gallery</button>
                  <button type="button" className="ml-auto rounded-md border border-red-900 px-3 py-2 text-sm text-red-300 hover:bg-red-950/50 disabled:opacity-50"
                    disabled={busy} onClick={() => removeGallery(active.slug, active.gallery.name, active.gallery.revision)}>Delete gallery</button>
                </div>
                <GalleryProjectEditor key={active.slug} slug={active.slug} gallery={active.gallery} onChange={change} onBusy={setEditorBusy} disabled={Boolean(label || pendingDelete)} />
              </>
            ) : !label && (
              <div className="grid h-full min-h-52 place-items-center rounded-xl border border-dashed border-neutral-800 p-6 text-center text-sm text-neutral-400">
                Select a gallery to view and arrange its albums.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
