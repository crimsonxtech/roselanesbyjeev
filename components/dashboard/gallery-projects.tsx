"use client";
import RecentlyDeleted, { deleted } from "./gallery-recovery";
import type { RecoveryEntry } from "@/lib/gallery-project";
import { ProjectCard } from "./project-cards";
import { useGalleryJobs } from "./use-gallery-jobs";
import { libraryPhotos } from "@/lib/gallery-library";
import {
  LayoutGrid,
  List,
  Search,
  RefreshCw,
  Images,
  Palette,
  ShieldCheck,
  Heart,
  Stamp,
  Send,
  Settings2,
  Eye,
  Link2,
} from "lucide-react";

const panels = [
  ["Photos & events", Images],
  ["Design", Palette],
  ["Access & expiry", ShieldCheck],
  ["Selections", Heart],
  ["Watermark", Stamp],
  ["Sharing", Send],
  ["Project settings", Settings2],
] as const;
type Panel = (typeof panels)[number][0];
type Initial = { job?: string; project?: string; create?: boolean };

import { ArrowLeft, ArrowUp, ExternalLink, ImageIcon, Plus } from "lucide-react";
import { useRef, useEffect, useState, useSyncExternalStore } from "react";
import { projectSlug } from "@/lib/gallery-project";
import type { GalleryEdit, GalleryListItem, GalleryOperation } from "@/lib/gallery-project";
import { GalleryProjectCreator } from "./gallery-project-creator";
import { GalleryProjectEditor } from "./gallery-project-editor";
import { errorText, galleryControl, galleryEndpoint, galleryPrimary, request } from "./gallery-upload";

type Listing = { items: GalleryListItem[]; cursor?: string };

import { GalleryJobs, newAlbum } from "./gallery-jobs";

export function GalleryProjects({
  origin,
  user,
  petal,
  initial,
}: {
  origin: string;
  user: string;
  petal: boolean;
  initial?: Initial;
}) {
  const store = useGalleryJobs(user, petal);
  return store && <Projects key={String(petal)} origin={origin} store={store} initial={initial} />;
}
function Projects({ origin, store, initial }: { origin: string; store: GalleryJobs; initial?: Initial }) {
  const [panel, setPanel] = useState<Panel>("Photos & events");
  const [query, search] = useState("");
  const [rows, showRows] = useState(false);
  const [filter, filterBy] = useState("all");
  useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const [selected, setSelected] = useState("");
  const creating = store.jobs.find((j) => j.id === selected);
  const locked = (slug: string) => store.jobs.some((j) => j.target && j.name === slug);
  const [listing, setListing] = useState<Listing>({ items: [] });
  const [active, setActive] = useState<{ slug: string; gallery: GalleryEdit } | null>(null);

  useEffect(() => {
    function saved(event: Event) {
      const { slug, gallery } = (event as CustomEvent<{ slug: string; gallery: GalleryEdit }>).detail;
      setActive((current) => (current?.slug === slug ? { slug, gallery } : current));
      setListing((previous) => ({
        ...previous,
        items: previous.items.map((item) =>
          item.slug === slug ? { ...item, photos: libraryPhotos(gallery).length, cover: gallery.cover } : item,
        ),
      }));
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
    request<Listing>(galleryEndpoint)
      .then((result) => {
        if (!disposed) setListing(result);
      })
      .catch((error) => {
        if (!disposed) setError(errorText(error));
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, []);

  async function loadList(cursor?: string) {
    setLoading(true);
    setError("");
    try {
      const next = await request<Listing>(
        cursor ? `${galleryEndpoint}?cursor=${encodeURIComponent(cursor)}` : galleryEndpoint,
      );
      setListing((previous) =>
        cursor
          ? {
              ...next,
              items: [...new Map([...previous.items, ...next.items].map((item) => [item.slug, item])).values()],
            }
          : next,
      );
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
      if (slug !== active?.slug) setPanel("Photos & events");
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
      revision: active.gallery.revision,
      ...operation,
    });
    deleted(gallery.undo);
    setActive({ slug: active.slug, gallery });
    setListing((previous) => ({
      ...previous,
      items: previous.items.map((item) =>
        item.slug === active.slug
          ? {
              ...item,
              title: gallery.name,
              cover: gallery.cover,
              albums: gallery.albums.length,
              photos: libraryPhotos(gallery).length,
              layout: gallery.layout,
            }
          : item,
      ),
    }));
  }

  async function removeGallery(slug: string, title: string, revision?: string) {
    if (!window.confirm(`Delete “${title}” and all its photos? You can restore this gallery for 5 minutes.`))
      return;
    setError("");
    setPendingDelete(slug);
    try {
      const result = await request<{ undo?: RecoveryEntry }>(
        `${galleryEndpoint}/${encodeURIComponent(slug)}`,
        "DELETE",
        { revision },
      );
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
      await navigator.clipboard.writeText(
        new URL(`/${encodeURIComponent(active.gallery.links?.[0] || active.slug)}`, origin).href,
      );
      setCopied(true);
    } catch {
      setError("Could not copy the link. Open the gallery to copy its address.");
    }
  }

  const published = listing.items.filter((item) => !item.interrupted);
  const interrupted = listing.items.filter(
    (item) => item.interrupted && !store.jobs.some((job) => projectSlug(job.link || job.name) === item.slug),
  );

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
    const update = () => {
      button.hidden = (scrollPanel.current?.scrollTop ?? 0) < 120;
    };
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
  }, [active?.slug, creating, panel]);

  function createProject() {
    const id = crypto.randomUUID();
    const job = { id, name: "", direct: true, albums: [{ ...newAlbum(), name: "Photos" }] };
    store.jobs.push(job);
    store.update(job);
    setSelected(id);
    setActive(null);
    setError("");
  }
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !initial) return;
    started.current = true;
    if (initial.job) setSelected(initial.job);
    else if (initial.project) void openGallery(initial.project);
    else if (initial.create) createProject();
    // Deep links open once. Reloading must never create another draft.
    if (initial.job || initial.project || initial.create) {
      const url = new URL(location.href);
      for (const key of ["project", "job", "create"]) url.searchParams.delete(key);
      history.replaceState(null, "", url);
    }
  }, [initial]);
  const library = !active && !creating;
  const shown = published.filter((item) => {
    const mode = item.layout ?? (item.albums === 1 ? "direct" : "albums");
    return (
      (filter === "all" || mode === filter) &&
      (item.title + " " + item.slug).toLowerCase().includes(query.trim().toLowerCase())
    );
  });

  return (
    <section className="gallery-workspace">
      <header className="project-heading">
        {!library && (
          <button
            className="icon-btn"
            disabled={busy}
            title="All projects"
            aria-label="All projects"
            onClick={() => {
              setActive(null);
              setSelected("");
              setError("");
            }}
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <h1>{active?.gallery.name || (creating ? "Project draft" : "Projects")}</h1>
        <RecentlyDeleted
          busy={busy}
          onRestore={async (slug) => {
            setActive(null);
            await Promise.all([loadList(), openGallery(slug)]);
          }}
        />
        {active ? (
          <>
            <a
              href={`/dashboard/preview?project=${encodeURIComponent(active.slug)}&studio=${store.petal ? "petalstories" : "roselanesbyjeev"}`}
              className="console-secondary"
              aria-label="Preview gallery"
              target="_blank"
              rel="noreferrer"
            >
              <Eye size={17} />
              <span>Preview</span>
            </a>
            <button className="console-action" aria-label="Share gallery" onClick={() => setPanel("Sharing")}>
              <Send size={16} />
              <span>Share</span>
            </button>
          </>
        ) : (
          library && (
            <button disabled={busy} className="console-action" onClick={createProject}>
              <Plus size={17} />
              Create project
            </button>
          )
        )}
      </header>
      <div className="gallery-notices space-y-3">
        {error && (
          <p role="alert" className="rounded-md border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">
            {error}
          </p>
        )}

        {library && !!interrupted.length && (
          <section className="space-y-3 rounded-xl border border-neutral-700 p-4">
            <h2 className="font-semibold">Interrupted drafts</h2>
            <p className="text-sm">
              These projects have photos in storage but are unpublished. Only recover uploads that have stopped.
            </p>
            {interrupted.map((item) => (
              <div key={item.slug} className="flex flex-wrap items-center justify-between gap-3">
                <span className="break-all">
                  {item.title} · {item.interrupted!.join(", ")}
                </span>
                <button className={galleryPrimary} disabled={busy} onClick={() => recover(item)}>
                  Recover &amp; Resume
                </button>
              </div>
            ))}
          </section>
        )}
        {store.storageError && (
          <p role="alert">Browser storage unavailable. Keep this tab open until you finish publishing.</p>
        )}
        {library && store.jobs.some((j) => j.running) && (
          <p role="status" className="text-sm">
            You can switch tabs or create another project. Keep this dashboard tab open.
          </p>
        )}
        {store.jobs
          .filter((job) => (active ? job.target && job.name === active.slug : !creating || job === creating))
          .map((job) => {
            const photos = job.albums.flatMap((a) => a.photos);
            const failed = photos.filter((p) => p.state === "failed").length;
            const saved = job.saved ?? 0;
            const total = saved + photos.length;
            const ready = saved + photos.filter((p) => p.result).length;
            return (
              <div
                key={job.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-700 p-3"
              >
                <div className="min-w-0 flex-1">
                  <strong className="block truncate">
                    {job.name || "Untitled project"}
                    {job.target && " · " + job.albums[0].name}
                  </strong>
                  <span className="text-sm">
                    {job.running ? job.checking || "Working…" : job.target ? "Review upload" : "Private draft"} ·{" "}
                    {job.target ? saved + " of " + total + " saved" : ready + " of " + photos.length + " ready"}
                  </span>
                  {failed > 0 && !job.running && (
                    <p className="text-sm font-semibold">{failed} failed · Open the draft to retry or skip</p>
                  )}
                  {!failed && job.error && !job.running && <p className="text-sm text-red-300">{job.error}</p>}
                  {!!photos.length && <progress aria-label="Photos prepared" max={total} value={ready} />}
                </div>
                {creating !== job && (
                  <button
                    className={galleryControl}
                    disabled={busy}
                    onClick={() => {
                      setSelected(job.id);
                      setActive(null);
                    }}
                  >
                    Open
                  </button>
                )}
                <button
                  className={galleryControl}
                  disabled={job.running || busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Dismiss this draft and its queue? Files already stored will remain in cloud storage.",
                      )
                    )
                      store.remove(job);
                  }}
                >
                  Dismiss
                </button>
              </div>
            );
          })}
      </div>
      {creating ? (
        <div className="gallery-create space-y-4">
          <GalleryProjectCreator key={creating.id} store={store} job={creating} onPublished={finishCreate} />
        </div>
      ) : !active ? (
        <div className="project-library">
          <div className="library-filters">
            <label>
              <Search size={16} />
              <input
                type="search"
                aria-label="Search projects"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="Search projects"
              />
            </label>
            <select aria-label="Gallery type" value={filter} onChange={(e) => filterBy(e.target.value)}>
              <option value="all">All types</option>
              <option value="direct">Direct photos</option>
              <option value="albums">Events</option>
            </select>
            <button
              className="icon-btn"
              aria-label="Refresh projects"
              title="Refresh projects"
              onClick={() => loadList()}
              disabled={loading || busy}
            >
              <RefreshCw size={16} />
            </button>
            <button
              className="icon-btn"
              aria-label="Grid view"
              aria-pressed={!rows}
              onClick={() => showRows(false)}
            >
              <LayoutGrid size={17} />
            </button>
            <button className="icon-btn" aria-label="List view" aria-pressed={rows} onClick={() => showRows(true)}>
              <List size={18} />
            </button>
          </div>
          <div className="section-title">
            <h2>Published projects</h2>
            <span className="muted">
              {shown.length}
              {listing.cursor ? "+" : ""}
            </span>
          </div>
          <div className="project-grid" data-rows={rows}>
            {shown.map((item) => (
              <button
                key={item.slug}
                type="button"
                className="project-card"
                disabled={busy}
                onClick={() => (item.deleting ? removeGallery(item.slug, item.title) : openGallery(item.slug))}
              >
                <ProjectCard item={item} opening={label === item.slug} />
                {item.deleting && <span className="text-red-300">Retry deletion</span>}
              </button>
            ))}
          </div>
          {(loading || label) && (
            <p role="status" className="muted py-4">
              {label ? "Opening gallery…" : "Loading projects…"}
            </p>
          )}
          {!loading && !shown.length && !error && (
            <div className="empty-library">
              <ImageIcon size={28} />
              {!published.length && !listing.cursor
                ? "Create a project to start your first gallery."
                : "No matches in the loaded projects."}
            </div>
          )}
          {listing.cursor && (
            <button
              className={galleryControl + " mt-4"}
              disabled={loading || busy}
              onClick={() => loadList(listing.cursor)}
            >
              Load more projects
            </button>
          )}
        </div>
      ) : (
        <div className="gallery-columns grid">
          <aside className="project-nav" aria-label="Project tools">
            {panels.map(([label, Icon]) => (
              <button key={label} aria-pressed={panel === label} onClick={() => setPanel(label)}>
                <Icon size={17} />
                {label}
              </button>
            ))}
          </aside>
          <div className="gallery-editor-shell min-w-0">
            <div ref={editor} className="gallery-editor-scroll space-y-4">
              {panel === "Sharing" && (
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`${origin}/${encodeURIComponent(active.gallery.links?.[0] || active.slug)}`}
                    className="console-secondary"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={16} />
                    View gallery
                  </a>
                  <button className="console-secondary" onClick={copyLink}>
                    <Link2 size={16} />
                    {copied ? "Link copied" : "Copy link"}
                  </button>
                </div>
              )}
              <GalleryProjectEditor
                panel={panel}
                origin={origin}
                store={store}
                key={active.slug}
                slug={active.slug}
                gallery={active.gallery}
                onChange={change}
                onBusy={setEditorBusy}
                disabled={locked(active.slug) || Boolean(label || pendingDelete)}
              />
              {panel === "Project settings" && (
                <div className="flex flex-wrap items-center gap-2">
                  <button className={galleryControl} disabled={busy} onClick={() => openGallery(active.slug)}>
                    Reload gallery
                  </button>
                  <button
                    className="ml-auto rounded-md border border-red-900 px-3 py-2 text-sm text-red-300"
                    disabled={busy || locked(active.slug)}
                    onClick={() => removeGallery(active.slug, active.gallery.name, active.gallery.revision)}
                  >
                    Delete gallery
                  </button>
                </div>
              )}
            </div>
            <button
              ref={topButton}
              hidden
              type="button"
              aria-label="Back to top of gallery"
              className="gallery-up"
              onClick={() =>
                scrollPanel.current?.scrollTo({
                  top: 0,
                  behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
                })
              }
            >
              <ArrowUp size={20} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
