"use client";
import GalleryAccess from "./gallery-access";
import type { GalleryJobs, Job } from "./gallery-jobs";
import { addUnique } from "./gallery-jobs";
import { PhotoPreview } from "./photo-preview";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Grip, ImageIcon, Pencil, Plus, Trash2, X } from "lucide-react";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Album, Photo, Section } from "@/components/pixora/lib/types";
import { HIGHLIGHTS_COLLECTION, type GalleryEdit, type GalleryOperation } from "@/lib/gallery-project";
import { GalleryFilePicker } from "./gallery-file-picker";
import { LocalGalleryPreview } from "./local-gallery-preview";
import {
  errorText, galleryControl, galleryInput, galleryPrimary, photoStatus,
  prepareGalleryFiles, type PendingPhoto,
} from "./gallery-upload";

const smallButton = "grid size-8 shrink-0 place-items-center rounded-md text-neutral-300 hover:bg-neutral-800 disabled:opacity-40";
const dangerButton = "rounded-md border border-red-900 px-3 py-2 text-sm text-red-300 hover:bg-red-950/40 disabled:opacity-50";

type SaveChange = (operation: GalleryOperation) => Promise<boolean>;

function CoverPicker({ albums, scope, current, disabled, save }: {
  albums: Album[];
  scope: "gallery" | "album";
  current?: string;
  disabled: boolean;
  save: SaveChange;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = `Change ${scope} cover`;
  const available = albums.some(album => album.sections.some(section => section.photos.length));
  return (
    <div className="mt-3 flex items-center gap-3">
      {current && <PhotoPreview src={current} alt={`Current ${scope} cover`} className="h-14 w-20 rounded-md object-cover" />}
      <button type="button" className={galleryControl} disabled={disabled || !available}
        onClick={() => { setFailed(false); setOpen(true); dialog.current?.showModal(); }}>{label}</button>
      <dialog ref={dialog} aria-label={label} onClose={() => setOpen(false)}
        className="m-auto max-h-[85vh] w-[min(94vw,900px)] overflow-auto rounded-xl bg-neutral-950 text-white backdrop:bg-black/80">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-neutral-950 p-4">
          <h3 className="font-semibold">{label}</h3>
          <button type="button" className={galleryControl} onClick={() => dialog.current?.close()}>Close</button>
        </div>
        {failed && <p role="alert" className="px-4 text-red-300">Could not save. Close to review the gallery error.</p>}
        {open && albums.map(album => album.sections.map((section, sectionIndex) => section.photos.length > 0 && (
          <div key={album.id + ":" + sectionIndex} className="p-4">
            <h4 className="mb-2">{album.name}{album.sections.length > 1 && " · " + section.name}</h4>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {section.photos.map((photo, index) => (
                <button type="button" key={index} disabled={disabled} aria-pressed={current === photo.display}
                  className="aspect-square overflow-hidden rounded-lg border-2 border-transparent hover:border-white aria-pressed:border-amber-400"
                  onClick={async () => {
                    const ok = await save({ action: "set-cover", scope, album: album.id, section: sectionIndex, index });
                    if (ok) dialog.current?.close();
                    else setFailed(true);
                  }}>
                  <PhotoPreview src={photo.thumb || photo.display} loading="lazy" className="size-full object-cover"
                    alt={photo.name || photo.originalFilename || `Photo ${index + 1}`} />
                </button>
              ))}
            </div>
          </div>
        )))}
      </dialog>
    </div>
  );
}

function NameForm({ label, initial = "", button, onSubmit, disabled, limit = 90 }: {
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
    if (changed && await onSubmit(value.trim()) && !initial) setValue("");
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 space-y-1 text-sm text-neutral-300">
        <span className="block">{label}</span>
        <input value={value} onChange={(event) => setValue(event.target.value)} maxLength={limit}
          disabled={disabled} required className={`${galleryInput} block w-full`} />
      </label>
      <button type="submit" disabled={disabled || !changed} className={galleryControl}>{button}</button>
    </form>
  );
}

function SortablePhoto({ photo, index, disabled, onPreview, onRename, onDelete }: {
  photo: Photo;
  index: number;
  disabled: boolean;
  onPreview: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: index, disabled });
  const name = photo.name || photo.originalFilename || "Photo";
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`min-w-0 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-900 ${isDragging ? "z-10 border-neutral-500 shadow-xl" : ""}`}>
      <button type="button" className="block aspect-[4/3] w-full overflow-hidden bg-neutral-800"
        aria-label={`Preview ${name}`} onClick={onPreview}>
        <PhotoPreview src={photo.thumb || photo.display} alt="" loading="lazy" className="size-full object-cover transition hover:scale-105" />
      </button>
      <div className="flex items-center gap-0.5 p-1.5">
        <button type="button" className={`${smallButton} touch-none cursor-grab active:cursor-grabbing`}
          aria-label={`Reorder ${name}`} disabled={disabled} {...attributes} {...listeners}>
          <Grip className="size-4" aria-hidden="true" />
        </button>
        <span className="min-w-0 flex-1 truncate px-1 text-xs text-neutral-200" title={name}>{name}</span>
        <button type="button" className={smallButton} disabled={disabled} aria-label={`Rename ${name}`} onClick={onRename}><Pencil className="size-3.5" aria-hidden="true" /></button>
        <button type="button" className={`${smallButton} hover:text-red-300`} disabled={disabled}
          aria-label={`Delete ${name}`} onClick={onDelete}><Trash2 className="size-3.5" aria-hidden="true" /></button>
      </div>
    </li>
  );
}

function SectionPhotos({ album, section, sectionIndex, disabled, save }: {
  album: Album;
  section: Section;
  sectionIndex: number;
  disabled: boolean;
  save: SaveChange;
}) {
  const [order, setOrder] = useState(() => section.photos.map((_, i) => i));
  const [preview, setPreview] = useState<number | null>(null);
  const [rename, setRename] = useState<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const dirty = order.some((id, index) => id !== index);
  function onDragEnd(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    const from = order.indexOf(Number(event.active.id));
    const to = order.indexOf(Number(event.over.id));
    if (from >= 0 && to >= 0) setOrder(arrayMove(order, from, to));
  }

  async function deletePhoto(index: number) {
    if (!window.confirm("Permanently delete this photo and its original file?")) return;
    await save({ action: "delete-photo", album: album.id, section: sectionIndex, index });
  }

  return (
    <div className="space-y-3">
      {section.photos.length ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-neutral-400">Drag photos by the handle to reorder.</p>
            {dirty && (
              <div className="flex gap-2">
                <button type="button" className={galleryControl} disabled={disabled}
                  onClick={() => setOrder(section.photos.map((_, i) => i))}>Reset</button>
                <button type="button" className={galleryPrimary} disabled={disabled}
                  onClick={() => save({ action: "order-photos", album: album.id, section: sectionIndex, order })}>Save photo order</button>
              </div>
            )}
          </div>
          <DndContext id="pixora-photo-order" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={order} strategy={rectSortingStrategy}>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]">
                {order.map((index) => (
                  <SortablePhoto key={index} index={index} photo={section.photos[index]} disabled={disabled}
                    onPreview={() => setPreview(index)} onRename={() => setRename(index)} onDelete={() => deletePhoto(index)} />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        </>
      ) : <p className="rounded-lg border border-dashed border-neutral-800 p-8 text-center text-sm text-neutral-400">This album has no photos yet.</p>}

      {preview !== null && (
        <dialog ref={(node) => { if (node && !node.open) node.showModal(); }} onClose={() => setPreview(null)}
          aria-label="Photo preview" className="m-auto max-h-[92vh] w-[min(94vw,1200px)] overflow-auto rounded-xl bg-neutral-950 p-4 text-white backdrop:bg-black/80">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-sm">{section.photos[preview].name || section.photos[preview].originalFilename || "Photo preview"}</h3>
            <button type="button" className={smallButton} autoFocus aria-label="Close preview" onClick={() => setPreview(null)}><X className="size-5" aria-hidden="true" /></button>
          </div>
          {album.sections.length > 1 && <select className={galleryInput} disabled={disabled} aria-label="Move photo to tab" value="" onChange={async e => {
            if (await save({action:"move-photo", album:album.id, section:sectionIndex, index:preview, target:Number(e.target.value)})) setPreview(null);
          }}><option disabled value="">Move photo to…</option>{album.sections.map((tab,i)=>i!==sectionIndex && <option key={i} value={i}>{tab.name}</option>)}</select>}
          <PhotoPreview src={section.photos[preview].display || section.photos[preview].thumb} alt=""
            className="mx-auto max-h-[76vh] w-full object-contain" />
        </dialog>
      )}
      {rename !== null && (
        <dialog ref={(node) => { if (node && !node.open) node.showModal(); }} onClose={() => setRename(null)}
          aria-label="Rename photo" className="m-auto w-[min(92vw,480px)] rounded-xl border border-neutral-800 bg-neutral-950 p-4 text-white backdrop:bg-black/75">
          <div className="mb-3 flex justify-end">
            <button type="button" className={smallButton} aria-label="Close rename" onClick={() => setRename(null)}><X className="size-5" aria-hidden="true" /></button>
          </div>
          <NameForm label="Photo name" button="Save name" initial={section.photos[rename].name ?? ""} limit={255}
            disabled={disabled} onSubmit={async (name) => {
              const ok = await save({ action: "rename-photo", album: album.id, section: sectionIndex, index: rename, name });
              if (ok) setRename(null);
              return ok;
            }} />
        </dialog>
      )}
    </div>
  );
}

function AlbumUploader({ slug, album, section, disabled, store, revision }: {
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
        job.error = "Review before adding. These may include older uploads. Original filenames and order are unavailable.";
      });
    } else void store.upload(job, batch);
  }

  return (
    <div className="space-y-3 rounded-lg border border-neutral-800 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <GalleryFilePicker label="Add photos" disabled={disabled} onChange={addFiles} />
        {queue.length > 0 && <button type="button" disabled={disabled} className={galleryPrimary} onClick={() => upload()}>
          Upload to {album.sections[section]?.name || "album"}
        </button>}
      </div>
      {!queue.length && <button disabled={disabled} className={galleryControl} onClick={() => upload(true)}>Recover uploads</button>}
      {message && <p role="status" className="text-sm text-neutral-300">{message}</p>}
      {queue.length > 0 && (
        <ul className="grid max-h-56 gap-2 overflow-auto sm:grid-cols-2 lg:grid-cols-3">
          {queue.map((photo) => (
            <li key={photo.id} className="flex min-w-0 items-center gap-2 rounded-md bg-neutral-900 p-2">
              <LocalGalleryPreview file={photo.file} className="size-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs" title={photo.file.name}>{photo.file.name}</p>
                <p className={`text-xs ${photo.state === "failed" ? "text-red-300" : "text-neutral-400"}`}>{photoStatus(photo)}</p>
                {(photo.state === "uploading" || photo.state === "optimizing") && <progress aria-label={photo.file.name} max={100} value={photo.state === "uploading" ? photo.progress : undefined} />}
              </div>
              <button type="button" className={smallButton} disabled={disabled} aria-label={`Remove ${photo.file.name} from upload queue`}
                onClick={() => setQueue((current) => current.filter((entry) => entry.id !== photo.id))}><X className="size-4" aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function GalleryProjectEditor({ store, slug, gallery, onChange, onBusy, disabled }: {
  slug: string;
  store: GalleryJobs;
  gallery: GalleryEdit;
  onChange: (operation: GalleryOperation) => Promise<void>;
  onBusy: (busy: boolean) => void;
  disabled: boolean;
}) {
  const [activeId, setActiveId] = useState(gallery.albums[0]?.id);
  const [activeSection, setActiveSection] = useState(0);
  const [working, setWorking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const highlights: Album | null = gallery.highlights.length ? {
    id: HIGHLIGHTS_COLLECTION, name: "Highlights", sections: [{ name: "Highlights", photos: gallery.highlights }],
  } : null;
  const album = activeId === HIGHLIGHTS_COLLECTION && highlights
    ? highlights
    : gallery.albums.find((item) => item.id === activeId) ?? gallery.albums[0] ?? highlights;
  const index = album ? gallery.albums.indexOf(album) : -1;
  const sectionIndex = album?.sections[activeSection] ? activeSection : 0;
  const section = album?.sections[sectionIndex];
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

  function shiftAlbum(delta: number) {
    const order = gallery.albums.map((item) => item.id);
    void save({ action: "order-albums", order: arrayMove(order, index, index + delta) });
  }

  return (
    <section className="space-y-5">
      <GalleryAccess key={slug} slug={slug} gallery={gallery} />
      {error && <p role="alert" className="rounded-md border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">{error}</p>}
      {gallery.cleanupPending && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-amber-900 p-3 text-sm text-amber-200">
          Some files could not be deleted from storage.
          <button type="button" className={galleryControl} disabled={busy} onClick={() => save({ action: "cleanup" })}>Retry cleanup</button>
        </div>
      )}
      <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-4">
        <NameForm key={gallery.name} label="Gallery name" initial={gallery.name} button="Save name" disabled={busy}
          onSubmit={(name) => save({ action: "rename", name })} />
        <CoverPicker scope="gallery" albums={highlights ? [...gallery.albums, highlights] : gallery.albums}
          current={gallery.cover} disabled={busy} save={save} />
        <p className="mt-2 break-all text-xs text-neutral-400">Client link /{slug}</p>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Albums</h2>
          <button type="button" disabled={busy} className={`${galleryControl} inline-flex items-center gap-2`} onClick={() => setAdding(!adding)}>
            <Plus className="size-4" aria-hidden="true" /> Add album
          </button>
        </div>
        {adding && (
          <NameForm label="New album name" button="Create album" disabled={busy} onSubmit={async (name) => {
            const ok = await save({ action: "add-album", name });
            if (ok) setAdding(false);
            return ok;
          }} />
        )}
        {gallery.albums.length === 0 && !adding && <p className="text-sm text-neutral-400">Add an album to upload photos.</p>}
        {(gallery.albums.length > 0 || highlights) && (
          <nav aria-label="Gallery albums" className="flex flex-wrap gap-2">
            {[...gallery.albums, ...(highlights ? [highlights] : [])].map((item) => (
              <button key={item.id} type="button" disabled={busy} aria-pressed={album?.id === item.id}
                onClick={() => { setActiveId(item.id); setActiveSection(0); setError(""); }}
                className={`${galleryControl} max-w-full break-words ${album?.id === item.id ? "border-neutral-400 bg-neutral-800" : ""}`}>
                {item.name}
              </button>
            ))}
          </nav>
        )}
        {album && (
          <div className="space-y-4 rounded-xl border border-neutral-800 p-4">
            {album.id !== HIGHLIGHTS_COLLECTION && <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1">
                <NameForm key={`${album.id}:${album.name}`} label="Album name" initial={album.name} button="Save name" disabled={busy}
                  onSubmit={(name) => save({ action: "rename-album", album: album.id, name })} />
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className={smallButton} disabled={busy || index === 0} aria-label="Move album earlier" onClick={() => shiftAlbum(-1)}>
                  <ArrowLeft className="size-4" aria-hidden="true" />
                </button>
                <button type="button" className={smallButton} disabled={busy || index === gallery.albums.length - 1} aria-label="Move album later" onClick={() => shiftAlbum(1)}>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
              </div>
              <button type="button" className={dangerButton} disabled={busy} onClick={() => {
                if (window.confirm(`Delete “${album.name}” and its photos?`)) void save({ action: "delete-album", album: album.id });
              }}>Delete album</button>
            </div>}
            {index >= 0 && gallery.albums.length > 1 && (
              <CoverPicker scope="album" albums={[album]} current={album.coverImage} disabled={busy} save={save} />
            )}
            {index >= 0 && <div className="flex flex-wrap items-end gap-3 rounded-xl border p-3">
              <NameForm key={"new:"+album.id+album.sections.length} label="New tab" button="Add tab" disabled={busy} onSubmit={async name=>{
                const ok=await save({action:"add-tab",album:album.id,section:sectionIndex,name}); if(ok) setActiveSection(album.sections.length); return ok;
              }}/>
              {section && <NameForm key={"current:"+album.id+sectionIndex+section.name} initial={section.name} label="Current tab" button="Rename tab" disabled={busy}
                onSubmit={name=>save({action:"rename-tab",album:album.id,section:sectionIndex,name})}/>}
              {album.sections.length>1 && <>
                {[-1,1].map(delta=><button key={delta} className={smallButton} disabled={busy || !album.sections[sectionIndex+delta]} onClick={async ()=>{
                  const target=sectionIndex+delta;
                  if(await save({action:"move-tab",album:album.id,section:sectionIndex,target})) setActiveSection(target);
                }}>{delta<0?"← Earlier":"Later →"}</button>)}
                <button className={smallButton} disabled={busy || !!section?.photos.length} onClick={()=>save({action:"delete-tab",album:album.id,section:sectionIndex})}>Delete empty tab</button>
              </>}
            </div>}
            {album.sections.length > 1 && (
              <label className="flex flex-wrap items-center gap-2 text-sm text-neutral-300">
                <ImageIcon className="size-4" aria-hidden="true" /> Active tab
                <select className={galleryInput} value={sectionIndex} disabled={busy} onChange={(event) => setActiveSection(Number(event.target.value))}>
                  {album.sections.map((entry, i) => <option key={i} value={i}>{entry.name}</option>)}
                </select>
              </label>
            )}
            {section && <SectionPhotos key={`${album.id}:${sectionIndex}:${gallery.revision}`} album={album} section={section} sectionIndex={sectionIndex} disabled={busy} save={save} />}
            <AlbumUploader key={`${album.id}:${sectionIndex}`} slug={slug} album={album} section={sectionIndex} disabled={busy}
              store={store} revision={gallery.revision} />
          </div>
        )}
      </div>
    </section>
  );
}
