"use client";
import RecentlyDeleted, {deleted} from "./gallery-recovery";
import type {RecoveryEntry} from "@/lib/gallery-project";
import { PhotoPreview } from "./photo-preview";

import { ArrowLeft, ArrowUp, ExternalLink, ImageIcon, Plus } from "lucide-react";
import { useRef, useEffect, useState, useSyncExternalStore } from "react";
import { projectSlug } from "@/lib/gallery-project";
import type { GalleryEdit, GalleryListItem, GalleryOperation } from "@/lib/gallery-project";
import { GalleryProjectCreator } from "./gallery-project-creator";
import { GalleryProjectEditor } from "./gallery-project-editor";
import { errorText, galleryControl, galleryEndpoint, galleryPrimary, request } from "./gallery-upload";

type Listing = { items: GalleryListItem[]; cursor?: string };

import { GalleryJobs, newAlbum } from "./gallery-jobs";

const stores = new Map<string, GalleryJobs>();

export function GalleryProjects({ origin, user, petal }: { origin: string; user: string; petal: boolean }) {
  const [store, setStore] = useState<GalleryJobs>();
  useEffect(() => {
    const key = user + ":" + petal;
    const jobs = stores.get(key) ?? new GalleryJobs(petal, user);
    stores.set(key, jobs);
    setStore(jobs);
  }, [user, petal]);
  return store && <Projects key={String(petal)} origin={origin} store={store} />;
}

function Projects({ origin, store }: { origin: string; store: GalleryJobs }) {
  useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const [selected, setSelected] = useState("");
  const creating = store.jobs.find(j => j.id === selected);
  const locked = (slug: string) => store.jobs.some(j => j.target && j.name === slug);
  const [listing, setListing] = useState<Listing>({ items: [] });
  const [active, setActive] = useState<{ slug: string; gallery: GalleryEdit } | null>(null);

  useEffect(() => {
    function saved(event: Event) {
      const { slug, gallery } = (event as CustomEvent<{ slug: string; gallery: GalleryEdit }>).detail;
      setActive(current => current?.slug === slug ? { slug, gallery } : current);
      setListing(previous => ({ ...previous, items: previous.items.map(item =>
        item.slug === slug ? { ...item, cover: gallery.cover } : item) }));
    }
    window.addEventListener("gallery-saved", saved);
    return () => window.removeEventListener("gallery-saved", saved);
  }, []);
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
      setSelected("");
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
    deleted(gallery.undo);
    setActive({ slug: active.slug, gallery });
    setListing((previous) => ({
      ...previous, items: previous.items.map((item) => item.slug === active.slug ? {
        ...item, title: gallery.name, cover: gallery.cover, albums: gallery.albums.length,
      } : item),
    }));
  }

  async function removeGallery(slug: string, title: string, revision?: string) {
    if (!window.confirm(`Delete “${title}” and all its photos? You can restore this gallery for 5 minutes.`)) return;
    setError("");
    setPendingDelete(slug);
    try {
      const result=await request<{undo?:RecoveryEntry}>(`${galleryEndpoint}/${encodeURIComponent(slug)}`, "DELETE", { revision });
      deleted(result.undo);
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
      await navigator.clipboard.writeText(new URL(`/${encodeURIComponent(active.gallery.links?.[0] || active.slug)}`, origin).href);
      setCopied(true);
    } catch {
      setError("Could not copy the link. Open the gallery to copy its address.");
    }
  }

  const published = listing.items.filter(item => !item.interrupted);
  const interrupted = listing.items.filter(item => item.interrupted &&
    !store.jobs.some(job => projectSlug(job.link || job.name) === item.slug));

  async function recover(item: GalleryListItem) {
    setLabel(item.slug);
    setError("");
    setActive(null);
    try {
      const job = await store.recover(item.slug, item.interrupted!);
      setSelected(job.id);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setLabel("");
    }
  }

  const busy = editorBusy || Boolean(label || pendingDelete);

  const editor = useRef<HTMLDivElement>(null);
  const scrollPanel = useRef<HTMLElement | null>(null);
  const topButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const panel = editor.current;
    const button = topButton.current;
    if (!panel || !button) return;
    const desktop = matchMedia("(min-width: 64rem)");
    const update = () => { button.hidden = (scrollPanel.current?.scrollTop ?? 0) < 120; };
    function connect() {
      scrollPanel.current?.removeEventListener("scroll", update);
      const target = desktop.matches ? panel : panel?.closest<HTMLElement>(".gallery-columns");
      if (!target) return;
      scrollPanel.current = target;
      target.scrollTop = 0;
      target.addEventListener("scroll", update);
      update();
    }
    connect();
    desktop.addEventListener("change", connect);
    return () => {
      desktop.removeEventListener("change", connect);
      scrollPanel.current?.removeEventListener("scroll", update);
    };
  }, [active?.slug, creating]);

  return (
    <section className="gallery-workspace space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Client galleries</h1>
        <button type="button" disabled={busy} className={`${galleryPrimary} inline-flex items-center gap-2`}
          onClick={() => { const id = crypto.randomUUID();
            const job = { id, name: "", direct: true, albums: [{...newAlbum(), name:"Photos"}] };
            store.jobs.push(job);
            store.update(job);
            setSelected(id); setActive(null); setError(""); }}>
          <Plus className="size-4" aria-hidden="true" /> Create Project
        </button>
      </header>
      <div className="gallery-notices space-y-3">
      {error && <p role="alert" className="rounded-md border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">{error}</p>}

      {!!interrupted.length && <section className="space-y-3 rounded-xl border border-neutral-700 p-4">
        <h2 className="font-semibold">Interrupted drafts</h2>
        <p className="text-sm">These projects have photos in storage but are unpublished. Only recover uploads that have stopped.</p>
        {interrupted.map(item => (
          <div key={item.slug} className="flex flex-wrap items-center justify-between gap-3">
            <span className="break-all">{item.title} · {item.interrupted!.join(", ")}</span>
            <button className={galleryPrimary} disabled={busy} onClick={() => recover(item)}>Recover &amp; Resume</button>
          </div>
        ))}
      </section>}
      {store.storageError && <p role="alert">Browser storage unavailable. Keep this tab open until you finish publishing.</p>}
      {store.jobs.some(j => j.running) && <p role="status" className="text-sm">You can switch tabs or create another project. Keep this dashboard tab open.</p>}
      {store.jobs.map(job => {
        const photos = job.albums.flatMap(a => a.photos);
        const failed = photos.filter(p => p.state === "failed").length;
        const saved = job.saved ?? 0;
        const total = saved + photos.length;
        const ready = saved + photos.filter(p => p.result).length;
        return <div key={job.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-700 p-3">
          <div className="min-w-0 flex-1">
            <strong className="block truncate">{job.name || "Untitled project"}{job.target && " · " + job.albums[0].name}</strong>
            <span className="text-sm">{job.running ? job.checking || "Working…" : job.target ? "Review upload" : "Private draft"} · {job.target ? saved + " of " + total + " saved" : ready + " of " + photos.length + " ready"}</span>
            {failed > 0 && !job.running && <p className="text-sm font-semibold">{failed} failed · Open the draft to retry or skip</p>}
            {!failed && job.error && !job.running && <p className="text-sm text-red-300">{job.error}</p>}
            {!!photos.length && <progress aria-label="Photos prepared" max={total} value={ready} />}
          </div>
          <button className={galleryControl} disabled={busy || creating === job}
            onClick={() => { setSelected(job.id); setActive(null); }}>Open</button>
          <button className={galleryControl} disabled={job.running || busy}
            onClick={() => { if (confirm("Dismiss this draft and its queue? Files already stored will remain in cloud storage.")) store.remove(job); }}>Dismiss</button>
        </div>;
      })}
      </div>
      {creating ? (
        <div className="gallery-create space-y-4">
          <button type="button" className={`${galleryControl} inline-flex items-center gap-2`}
            disabled={busy} onClick={() => setSelected("")}>
            <ArrowLeft className="size-4" aria-hidden="true" /> All galleries
          </button>
          <GalleryProjectCreator key={creating.id} store={store} job={creating} onPublished={finishCreate} />
        </div>
      ) : (
        <div className="gallery-columns grid items-start gap-5 xl:grid-cols-[18rem_minmax(0,1fr)]">
          <aside aria-label="Published galleries" className="flex flex-col min-w-0 rounded-xl border border-neutral-800 bg-neutral-900/40 p-3">
            <div className="mb-3 flex items-center justify-between px-1">
              <h2 className="text-sm font-semibold">Published projects</h2>
              <button type="button" onClick={() => loadList()} disabled={loading || busy} className="rounded px-2 py-1 text-xs text-neutral-300 hover:bg-neutral-800 disabled:opacity-50">Refresh</button>
            </div>
            <ul className="grid content-start gap-2 sm:grid-cols-2 max-h-[40dvh] xl:max-h-none xl:min-h-0 xl:grid-cols-1 overflow-y-auto">
              {published.map((item) => (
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
            {!loading && !published.length && !listing.cursor && <p className="p-2 text-sm text-neutral-400">No published galleries yet.</p>}
            {listing.cursor && <button type="button" disabled={loading || busy} onClick={() => loadList(listing.cursor)} className={`${galleryControl} mt-3 w-full`}>Load more</button>}
            <RecentlyDeleted busy={busy} onRestore={async slug=>{
              setActive(null);
              await Promise.all([loadList(),openGallery(slug)]);
            }}/>
          </aside>

          <div className="gallery-editor-shell min-w-0">
          <div ref={editor} className="gallery-editor-scroll space-y-4">
            {label && <p role="status" className="text-sm text-neutral-400">Opening gallery…</p>}
            {active ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <a href={`/dashboard/preview?project=${encodeURIComponent(active.slug)}&studio=${store.petal?"petalstories":"roselanesbyjeev"}`} className={galleryPrimary} target="_blank" rel="noreferrer">Preview gallery</a>
                  <a href={`${origin}/${encodeURIComponent(active.gallery.links?.[0] || active.slug)}`} className={`${galleryControl} inline-flex items-center gap-2`} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-4" aria-hidden="true" /> View gallery
                  </a>
                  <button type="button" className={galleryControl} onClick={copyLink}>{copied ? "Link copied" : "Copy link"}</button>
                  <button type="button" className={galleryControl} disabled={busy} onClick={() => openGallery(active.slug)}>Reload gallery</button>
                  <button type="button" className="ml-auto rounded-md border border-red-900 px-3 py-2 text-sm text-red-300 hover:bg-red-950/50 disabled:opacity-50"
                    disabled={busy || locked(active.slug)} onClick={() => removeGallery(active.slug, active.gallery.name, active.gallery.revision)}>Delete gallery</button>
                </div>
                <GalleryProjectEditor origin={origin} store={store} key={active.slug} slug={active.slug} gallery={active.gallery} onChange={change} onBusy={setEditorBusy} disabled={locked(active.slug) || Boolean(label || pendingDelete)} />
              </>
            ) : !label && (
              <div className="grid h-full min-h-52 place-items-center rounded-xl border border-dashed border-neutral-800 p-6 text-center text-sm text-neutral-400">
                Select a gallery to view and arrange its albums.
              </div>
            )}
          </div>
          <button ref={topButton} hidden type="button" aria-label="Back to top of gallery"
            className="gallery-up" onClick={() => scrollPanel.current?.scrollTo({
              top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
            })}>
            <ArrowUp size={20} />
          </button>
          </div>
        </div>
      )}
    </section>
  );
}
