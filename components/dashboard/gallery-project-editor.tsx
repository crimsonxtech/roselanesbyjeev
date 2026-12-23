"use client";
import { imageLabel, isPlaceholderTab } from "@/lib/gallery-library";
import { GalleryPresentation } from "./gallery-sharing";
import GalleryAccess from "./gallery-access";
import GalleryDesigner from "./gallery-designer";
import GalleryWatermark from "./gallery-watermark";
import type { GalleryJobs, Job } from "./gallery-jobs";
import { addUnique } from "./gallery-jobs";
import { PhotoPreview } from "./photo-preview";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { X } from "lucide-react";
import Organizer from "./gallery-organizer";
import CoverFraming from "./cover-framing";
import type { Album, CoverFocus } from "@/components/pixora/lib/types";
import { HIGHLIGHTS_COLLECTION, type GalleryEdit, type GalleryOperation } from "@/lib/gallery-project";
import { GalleryFilePicker } from "./gallery-file-picker";
import { LocalGalleryPreview } from "./local-gallery-preview";
import {
  errorText,
  galleryControl,
  galleryInput,
  galleryPrimary,
  photoStatus,
  prepareGalleryFiles,
  type PendingPhoto,
} from "./gallery-upload";

const smallButton =
  "grid size-8 shrink-0 place-items-center rounded-md text-neutral-300 hover:bg-neutral-800 disabled:opacity-40";
type SaveChange = (operation: GalleryOperation) => Promise<boolean>;

function CoverPicker({
  design,
  albums,
  scope,
  current,
  focus,
  disabled,
  save,
}: {
  design?: GalleryEdit["design"];
  albums: Album[];
  scope: "gallery" | "album";
  current?: string;
  focus?: CoverFocus;
  disabled: boolean;
  save: SaveChange;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [limit, setLimit] = useState(30);
  const [failed, setFailed] = useState(false);
  const [frame, setFrame] = useState<{
    src: string;
    operation: Extract<GalleryOperation, { action: "set-cover" | "set-cover-focus" }>;
  }>();
  function adjust(src: string) {
    setFailed(false);
    setFrame({
      src,
      operation: { action: "set-cover-focus", scope, album: scope === "album" ? albums[0].id : undefined },
    });
    dialog.current?.showModal();
    dialog.current?.scrollTo(0, 0);
  }
  const target = scope === "album" ? "event" : "gallery";
  const label = `Change ${target} cover`;
  const available = albums.some((album) => album.sections.some((section) => section.photos.length));
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      {current && (
        <PhotoPreview
          src={current}
          alt={`Current ${target} cover`}
          className="h-14 w-20 rounded-md object-cover"
        />
      )}
      <button
        type="button"
        className={galleryControl}
        disabled={disabled || !available}
        onClick={() => {
          setFailed(false);
          setSelected(scope === "album" ? albums[0].id : undefined);
          setLimit(30);
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {label}
      </button>
      {current && (
        <button type="button" disabled={disabled} className={galleryControl} onClick={() => adjust(current)}>
          {scope === "album" ? "Adjust focus" : "Adjust gallery focus"}
        </button>
      )}
      <dialog
        ref={dialog}
        aria-label={frame ? "Adjust cover focus" : label}
        onClose={() => {
          setOpen(false);
          setFrame(undefined);
        }}
        className="m-auto max-h-[85vh] w-[min(94vw,900px)] overflow-auto rounded-xl bg-neutral-950 text-white backdrop:bg-black/80"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between bg-neutral-950 p-4">
          <h3 className="font-semibold">{frame ? "Adjust cover focus" : label}</h3>
          <button type="button" className={galleryControl} onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        {failed && (
          <p role="alert" className="px-4 text-red-300">
            Could not save. Close to review the gallery error.
          </p>
        )}
        {frame ? (
          <CoverFraming
            design={design}
            src={frame.src}
            initial={frame.src === current ? focus : undefined}
            album={scope === "album"}
            busy={disabled}
            cancel={() => dialog.current?.close()}
            save={async (position) => {
              if (await save({ ...frame.operation, focus: position })) dialog.current?.close();
              else setFailed(true);
            }}
          />
        ) : (
          open &&
          albums.map((album) => {
            const count = album.sections.reduce((n, s) => n + s.photos.length, 0);
            const active = selected === album.id;
            const entries = active
              ? album.sections.flatMap((section, sectionIndex) =>
                  section.photos.map((photo, index) => ({ photo, index, sectionIndex })),
                )
              : [];
            return (
              <div key={album.id} className="px-4 pb-3">
                <button
                  type="button"
                  disabled={!count}
                  aria-expanded={active}
                  className={galleryControl + " flex w-full items-center justify-between gap-2 text-left"}
                  onClick={() => {
                    setSelected(active ? undefined : album.id);
                    setLimit(30);
                    setFailed(false);
                  }}
                >
                  <span>
                    {active ? "▾" : "▸"} {album.name}
                  </span>
                  <span>{count} images</span>
                </button>
                {active && (
                  <>
                    <div className="grid grid-cols-2 gap-2 py-3 sm:grid-cols-5">
                      {entries.slice(0, limit).map(({ photo, index, sectionIndex }) => (
                        <button
                          type="button"
                          key={sectionIndex + ":" + index}
                          disabled={disabled}
                          title={imageLabel(photo)}
                          aria-pressed={current === photo.display}
                          className="min-w-0 overflow-hidden rounded-lg border-2 border-transparent hover:border-white aria-pressed:border-amber-400"
                          onClick={() => {
                            if (photo.display === current) return adjust(photo.display);
                            setFailed(false);
                            setFrame({
                              src: photo.display,
                              operation: {
                                action: "set-cover",
                                scope,
                                album: album.id,
                                section: sectionIndex,
                                index,
                              },
                            });
                            dialog.current?.scrollTo(0, 0);
                          }}
                        >
                          <PhotoPreview
                            src={photo.thumb || photo.display}
                            loading="lazy"
                            className="aspect-square w-full object-cover"
                            alt=""
                          />
                          <span className="block truncate p-1 text-xs">{imageLabel(photo)}</span>
                        </button>
                      ))}
                    </div>
                    {count > limit && (
                      <button type="button" className={galleryControl} onClick={() => setLimit((n) => n + 30)}>
                        Show more ({count - limit} remaining)
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })
        )}
      </dialog>
    </div>
  );
}

function NameForm({
  label,
  initial = "",
  button,
  onSubmit,
  disabled,
  limit = 90,
}: {
  label: string;
  initial?: string;
  button: string;
  onSubmit: (value: string) => Promise<boolean>;
  disabled: boolean;
  limit?: number;
}) {
  const [value, setValue] = useState(initial);
  const changed = !!value.trim() && value.trim() !== initial;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changed && (await onSubmit(value.trim())) && !initial) setValue("");
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 space-y-1 text-sm text-neutral-300">
        <span className="block">{label}</span>
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={limit}
          disabled={disabled}
          required
          className={`${galleryInput} block w-full`}
        />
      </label>
      <button type="submit" disabled={disabled || !changed} className={galleryControl}>
        {button}
      </button>
    </form>
  );
}

function AlbumUploader({
  slug,
  album,
  section,
  disabled,
  store,
  revision,
}: {
  slug: string;
  album: Album;
  section: number;
  disabled: boolean;
  store: GalleryJobs;
  revision: string;
}) {
  const [queue, setQueue] = useState<PendingPhoto[]>([]);
  const [message, setMessage] = useState("");

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const valid = prepareGalleryFiles(files);
    setMessage(valid.length === files.length ? "" : "Choose JPG, PNG, WebP, or TIFF images up to 60 MB.");
    const next = [...queue];
    addUnique(next, valid);
    setQueue(next);
  }

  function upload(recover = false) {
    const batch = { id: album.id, name: album.name, photos: queue };
    const job: Job = { id: crypto.randomUUID(), name: slug, albums: [batch], target: { section, revision } };
    store.jobs.push(job);
    setQueue([]);
    if (recover) {
      void store.run(job, async () => {
        batch.photos = await store.scan(job, batch);
        if (!batch.photos.length) throw Error("No unlinked originals found. Dismiss this queue to continue.");
        job.error =
          "Review before adding. These may include older uploads. Original filenames and order are unavailable.";
      });
    } else void store.upload(job, batch);
  }

  return (
    <div className="event-uploads">
      <div className="flex flex-wrap items-center gap-2">
        <GalleryFilePicker label="Add photos" disabled={disabled} onChange={addFiles} />
        {queue.length > 0 && (
          <button type="button" disabled={disabled} className={galleryPrimary} onClick={() => upload()}>
            Upload to {isPlaceholderTab(album.sections[section]?.name) ? album.name : album.sections[section].name}
          </button>
        )}
        {!queue.length && (
          <button
            title="Find unlinked originals for this event"
            disabled={disabled}
            className={galleryControl}
            onClick={() => upload(true)}
          >
            Recover uploads
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="text-sm text-neutral-300">
          {message}
        </p>
      )}
      {queue.length > 0 && (
        <ul className="grid max-h-56 gap-2 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
          {queue.map((photo) => (
            <li key={photo.id} className="flex min-w-0 items-center gap-2 rounded-md bg-neutral-900 p-2">
              <LocalGalleryPreview file={photo.file} className="size-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs" title={photo.file.name}>
                  {photo.file.name}
                </p>
                <p className={`text-xs ${photo.state === "failed" ? "text-red-300" : "text-neutral-400"}`}>
                  {photoStatus(photo)}
                </p>
                {(photo.state === "uploading" || photo.state === "optimizing") && (
                  <progress
                    aria-label={photo.file.name}
                    max={100}
                    value={photo.state === "uploading" ? photo.progress : undefined}
                  />
                )}
              </div>
              <button
                type="button"
                className={smallButton}
                disabled={disabled}
                aria-label={`Remove ${photo.file.name} from upload queue`}
                onClick={() => setQueue((current) => current.filter((entry) => entry.id !== photo.id))}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function GalleryProjectEditor({
  panel,
  origin,
  store,
  slug,
  gallery,
  onChange,
  onBusy,
  disabled,
}: {
  panel: string;
  origin: string;
  slug: string;
  store: GalleryJobs;
  gallery: GalleryEdit;
  onChange: (operation: GalleryOperation) => Promise<void>;
  onBusy: (busy: boolean) => void;
  disabled: boolean;
}) {
  const [working, setWorking] = useState(false);

  const [error, setError] = useState("");
  const highlights: Album | null = gallery.highlights.length
    ? {
        id: HIGHLIGHTS_COLLECTION,
        name: "Highlights",
        sections: [{ name: "Highlights", photos: gallery.highlights }],
      }
    : null;
  const busy = disabled || working;

  async function save(operation: GalleryOperation) {
    setError("");
    setWorking(true);
    onBusy(true);
    try {
      await onChange(operation);
      return true;
    } catch (error) {
      setError(errorText(error));
      return false;
    } finally {
      setWorking(false);
      onBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      {["Access & expiry", "Sharing", "Selections"].includes(panel) && (
        <GalleryAccess
          panel={panel}
          url={new URL("/" + encodeURIComponent(gallery.links?.[0] || slug), origin).href}
          studio={store.petal ? "Petal Stories" : "Roselanes by Jeev"}
          key={slug}
          slug={slug}
          gallery={gallery}
        />
      )}
      {panel === "Design" && (
        <GalleryDesigner slug={slug} petal={store.petal} gallery={gallery} disabled={busy} save={save} />
      )}
      {panel === "Watermark" && <GalleryWatermark gallery={gallery} disabled={busy} save={save} />}
      {error && (
        <p role="alert" className="rounded-md border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
      {gallery.cleanupPending && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-md border border-amber-900 p-3 text-sm text-amber-200"
        >
          Some files could not be deleted from storage.
          <button
            type="button"
            className={galleryControl}
            disabled={busy}
            onClick={() => save({ action: "cleanup" })}
          >
            Retry cleanup
          </button>
        </div>
      )}
      {panel === "Project settings" && (
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-4">
          <NameForm
            key={gallery.name}
            label="Gallery name"
            initial={gallery.name}
            button="Save name"
            disabled={busy}
            onSubmit={(name) => save({ action: "rename", name })}
          />
          <CoverPicker
            design={gallery.design}
            scope="gallery"
            albums={highlights ? [...gallery.albums, highlights] : gallery.albums}
            focus={gallery.coverFocus}
            current={gallery.cover}
            disabled={busy}
            save={save}
          />
          <GalleryPresentation gallery={gallery} busy={busy} slug={slug} save={save} />
        </div>
      )}
      <div className="space-y-4" hidden={panel !== "Photos & events"}>
        <Organizer
          slug={slug}
          gallery={gallery}
          save={save}
          busy={busy}
          cover={(album) => (
            <CoverPicker
              design={gallery.design}
              scope="album"
              albums={[album]}
              focus={album.coverFocus}
              current={album.coverImage}
              disabled={busy}
              save={save}
            />
          )}
          upload={(album, section) => (
            <AlbumUploader
              key={album.id + ":" + section}
              slug={slug}
              album={album}
              section={section}
              disabled={busy}
              store={store}
              revision={gallery.revision}
            />
          )}
        />
      </div>
    </section>
  );
}
