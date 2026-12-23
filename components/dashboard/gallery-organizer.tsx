"use client";
import { usePhotoSelection } from "../use-photo-selection";
import { memo, useRef, useLayoutEffect, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  pointerWithin,
  closestCenter,
  type DragEndEvent,
  type CollisionDetection,
} from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { Scan, Expand, Pencil, Trash2, Plus, FolderPlus, X } from "lucide-react";
import type { Album, Photo } from "@/components/pixora/lib/types";
import {
  HIGHLIGHTS_COLLECTION as HI,
  albumSlug,
  type GalleryEdit,
  type GalleryOperation,
} from "@/lib/gallery-project";
import { isPlaceholderTab, hasGalleryTabs, type GallerySort, libraryPhotos, identity, groups, type Location } from "@/lib/gallery-library";
import { imageLabel } from "@/lib/gallery-library";
import { PhotoPreview } from "./photo-preview";
import { DownloadPhotos } from "./gallery-download";
import { request, galleryEndpoint, galleryControl, galleryPrimary, galleryInput, errorText } from "./gallery-upload";

type Props = {
  slug: string;
  gallery: GalleryEdit;
  busy: boolean;
  save: (op: GalleryOperation) => Promise<boolean>;
  cover: (a: Album) => ReactNode;
  upload: (a: Album, i: number) => ReactNode;
};
type Meta = { bytes: number; date?: string; capture?:string|null };
type Drag = { kind: "photo" | "album" | "tab"; i: number; name: string; photo?: Photo };
type Item = Location & { position: number };
const collision: CollisionDetection = (args) => {
  const type = args.active.data.current?.kind;
  const filtered = {
    ...args,
    droppableContainers: args.droppableContainers.filter((d) => type === "photo" || d.data.current?.kind === type),
  };
  const hits = args.pointerCoordinates ? pointerWithin(filtered) : closestCenter(filtered);
  // The sticky All button can overlap photo tiles during a drag.
  const all = args.pointerCoordinates && hits.find(hit => hit.id === "album-all");
  return all ? [all] : hits;
};
function useTile(d: Drag, busy: boolean) {
  const id = d.kind + ":" + d.i;
  const drag = useDraggable({ id, data: d, disabled: busy });
  const drop = useDroppable({ id, data: d, disabled: busy });
  return { drag, drop };
}
type SaveName = (name: string) => Promise<boolean>;
function InlineName({
  initial = "",
  label,
  busy,
  save,
  close,
}: {
  initial?: string;
  label: string;
  busy: boolean;
  save: SaveName;
  close: () => void;
}) {
  return (
    <form
      className="flex gap-1"
      onSubmit={async (e) => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get("name")).trim();
        if (name && (initial === name || (await save(name)))) close();
      }}
    >
      <input
        className={galleryInput + " w-40"}
        autoFocus
        name="name"
        aria-label={label}
        defaultValue={initial}
        placeholder={label}
        maxLength={90}
        required
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
      />
      <button disabled={busy} className={galleryPrimary}>
        Save
      </button>
      <button type="button" className={galleryControl} aria-label="Cancel" onClick={close}>
        <X size={16} />
      </button>
    </form>
  );
}
function AddChip({ label, busy, save }: { label: string; busy: boolean; save: SaveName }) {
  const [open, set] = useState(false);
  return open ? (
    <InlineName label={label} busy={busy} save={save} close={() => set(false)} />
  ) : (
    <button className={galleryControl+" add-collection"} title={label} aria-label={label} disabled={busy} onClick={() => set(true)}>
      <Plus size={16} /><span>{label}</span>
    </button>
  );
}
function Chip({
  d,
  active,
  busy,
  onOpen,
  edit,
  remove,
}: {
  d: Drag;
  active: boolean;
  busy: boolean;
  onOpen: () => void;
  edit: SaveName;
  remove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const { drag, drop } = useTile(d, busy);
  if (editing)
    return (
      <InlineName
        initial={d.name}
        label={"Rename " + d.name}
        busy={busy}
        save={edit}
        close={() => setEditing(false)}
      />
    );
  return (
    <div className="organizer-chip" ref={drop.setNodeRef} data-over={drop.isOver} data-active={active}>
      <button
        className="drag-hit"
        disabled={busy}
        ref={drag.setNodeRef}
        {...drag.listeners}
        {...drag.attributes}
        onClick={onOpen}
        title={d.name}
      >
        {d.name}
      </button>
      <div className="chip-actions">
        <button disabled={busy} aria-label={"Rename " + d.name} onClick={() => setEditing(true)}>
          <Pencil size={14} />
        </button>
        <button disabled={busy} aria-label={"Delete " + d.name} onClick={remove}>
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
function AllTab({active,busy,onOpen}:{active:boolean;busy:boolean;onOpen:()=>void}){
  const {setNodeRef,isOver}=useDroppable({id:"album-all",data:{kind:"all"},disabled:active||busy});
  return <button ref={setNodeRef} className={isOver?galleryPrimary:galleryControl}
    aria-pressed={active} disabled={busy} onClick={onOpen}>All</button>;
}
function Destination({ album, i }: { album: Album; i: number }) {
  const { setNodeRef, isOver } = useDroppable({
    id: "destination:" + album.id + ":" + i,
    data: { kind: "tab", i, album: album.id },
  });
  return (
    <div ref={setNodeRef} className="organizer-chip px-4 py-2" data-over={isOver}>
      {album.sections[i].name}
    </div>
  );
}
const PhotoRow = memo(function PhotoRow({ row, columns, height, items, children }: {
  row: number;
  columns: number;
  height: number;
  items: Item[];
  children: (item: Item) => ReactNode;
}) {
  return (
    <div className="absolute inset-x-0 grid gap-3" style={{ top: row * height, gridTemplateColumns: "inherit" }}>
      {items.slice(row * columns, (row + 1) * columns).map(children)}
    </div>
  );
});

// Render a small window of rows and keep the drag source mounted during auto-scroll.
function PhotoGrid({ items, active, details, children, begin }: {
  begin: React.MouseEventHandler<HTMLDivElement>;
  items: Item[];
  active?: number;
  details: boolean;
  children: (item: Item) => ReactNode;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ columns: 1, height: 0, first: 0, last: 0 });
  useLayoutEffect(() => {
    const node = grid.current!;
    const editor = node.closest<HTMLElement>(".gallery-editor-scroll")!;
    const columns = node.closest<HTMLElement>(".gallery-columns")!;
    let frame = 0;
    let previous = "";
    function measure() {
      frame = 0;
      const panel = matchMedia("(min-width: 64rem)").matches ? editor : columns;
      const style = getComputedStyle(node);
      const tracks = style.gridTemplateColumns.split(" ");
      const count = tracks.length;
      const gap = parseFloat(style.rowGap) || 0;
      // Square thumbnail plus the caption, optional file details and row gap.
      const height = parseFloat(tracks[0]) + 32 + (details ? 22 : 0) + gap;
      if (!height) return;
      const offset = panel.getBoundingClientRect().top - node.getBoundingClientRect().top;
      const first = Math.max(0, Math.floor(offset / height) - 2);
      const last = Math.max(0, Math.ceil((offset + panel.clientHeight) / height) + 2);
      const key = [count, height, first, last].join(":");
      if (key === previous) return;
      previous = key;
      setLayout({ columns: count, height, first, last });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const resize = new ResizeObserver(schedule);
    for (const el of [node, editor, columns, node.parentElement!]) resize.observe(el);
    editor.addEventListener("scroll", schedule, { passive: true });
    columns.addEventListener("scroll", schedule, { passive: true });
    measure();
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      editor.removeEventListener("scroll", schedule);
      columns.removeEventListener("scroll", schedule);
    };
  }, [details, items.length]);
  const { columns, height, first, last } = layout;
  const rows = Math.ceil(items.length / columns);
  const indices = new Set<number>();
  for (let row = first; row < Math.min(last, rows); row++) indices.add(row);
  if (active !== undefined) {
    const index = items.findIndex(item => item.position === active);
    if (index >= 0) indices.add(Math.floor(index / columns));
  }
  return (
    <div ref={grid} onMouseDownCapture={begin} onDragStart={e=>e.preventDefault()} className="gallery-photo-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5"
      style={{ height: rows * height }}>
      {[...indices].map(row => (
        <PhotoRow key={row} row={row} columns={columns} height={height} items={items}>
          {children}
        </PhotoRow>
      ))}
    </div>
  );
}
function Tile({
  entry,
  checked,
  toggle,
  pickIndex,
  preview,
  edit,
  remove,
  folder,
  busy,
  meta,
}: {
  entry: Item;
  checked: boolean;
  toggle: (shift:boolean) => void;
  pickIndex:number;
  preview: () => void;
  edit: () => void;
  remove: () => void;
  folder: () => void;
  busy: boolean;
  meta?: Meta;
}) {
  const { photo: p, position: i } = entry;
  const name = imageLabel(p);
  const { drag, drop } = useTile({ kind: "photo", i, name, photo: p }, busy);
  return (
    <article data-pick={pickIndex} ref={drop.setNodeRef} className="organizer-photo" data-over={drop.isOver} data-active={checked}>
      <button
        className="drag-hit block w-full"
        disabled={busy}
        {...drag.listeners}
        {...drag.attributes}
        ref={drag.setNodeRef}
        onClick={event=>toggle(event.shiftKey)}
        onDoubleClick={preview}
        aria-pressed={checked}
        aria-label={"Select photo " + name}
      >
        <PhotoPreview
          className="aspect-square w-full rounded-xl object-cover"
          src={p.thumb || p.display}
          alt={name}
          draggable={false}
          loading="lazy"
        />
      </button>
      <input
        className="absolute left-2 top-2 size-5"
        type="checkbox"
        checked={checked}
        onChange={e=>toggle((e.nativeEvent as MouseEvent).shiftKey)}
        aria-label={"Select " + name}
      />
      <div className="photo-tools">
        <button title="Preview photo" onClick={preview}><Expand size={15}/></button>
        <button title="Add to event or tab" onClick={folder}>
          <FolderPlus size={15} />
        </button>
        <button title="Edit title" onClick={edit}>
          <Pencil size={15} />
        </button>
        <button title="Delete photo" onClick={remove}>
          <Trash2 size={15} />
        </button>
      </div>
      <div className="photo-caption flex items-center justify-between gap-1 px-1">
        <span className="min-w-0 truncate text-sm" title={name}>
          {name}
        </span>
        <DownloadPhotos icon label="Download original" photos={[p]} name={name} />
      </div>
      {meta && "capture" in meta && <small>{meta.capture ? new Date(meta.capture).toLocaleString() : "No capture date"}</small>}
      {meta && meta.bytes > 0 && (
        <small>
          {(meta.bytes / 1048576).toFixed(1)} MB {meta.date && " · " + new Date(meta.date).toLocaleDateString()}
        </small>
      )}
    </article>
  );
}
export default function Organizer({ slug, gallery, save, busy, cover, upload }: Props) {
  const albums = groups(gallery);
  const [source, setSource] = useState<string | undefined>(albums[0]?.id);
  const album = albums.find((a) => a.id === source);
  const [tab, setTab] = useState<number>();
  const showTabs = album && album.id !== HI && hasGalleryTabs(album);
  const savedSort = !album ? gallery.sortBy : album.id === HI ? gallery.highlightsSort :
    tab === undefined ? album.sortBy : album.sections[tab]?.sortBy;
  // The stored sequence is authoritative until the admin previews another sort.
  const [sort, setSort] = useState<GallerySort | "">();
  const [selected, select] = useState<number[]>([]);
  const [dragging, drag] = useState<Drag>();
  const [hovered, hover] = useState<Album>();
  const hoverTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  const [view, preview] = useState<Photo>();
  const [removal, askRemoval] = useState<{section:number; indices:number[]; whole:boolean; revision:string}>();
  const [folder, openFolder] = useState<Item[]>([]);
  const [metadata, setMeta] = useState<Map<string, Meta>>();
  const [message, notify] = useState("");
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 2 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 135, tolerance: 7 } }),
    useSensor(KeyboardSensor),
  );
  const list = useMemo(
    () => libraryPhotos(gallery, source, tab).map((l, position) => ({ ...l, position })),
    [gallery, source, tab],
  );
  const [draft, setDraft] = useState<{base: Item[]; items: Item[]}>();
  const pending = draft?.base === list ? draft.items : undefined;
  useEffect(() => {
    if (!pending) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);
  function cancelOrder() {
    setDraft(undefined);
    setSort(undefined);
  }
  const byCapture = sort==="date" || sort==="oldest";
  const [dates,setDates]=useState<Map<string,string|null>>(new Map());
  const [checked,setChecked]=useState(0);
  const pendingDates = useMemo(()=>byCapture ? list.filter(({photo})=>photo.capturedAt===undefined && !dates.has(identity(photo))) : [], [list,dates,byCapture]);
  useEffect(()=>{
    if(!pendingDates.length)return;
    let active=true;
    setChecked(0);
    const all = [...gallery.highlights, ...gallery.albums.flatMap(a=>a.sections.flatMap(s=>s.photos))];
    const positions=new Map(all.map((photo,i)=>[identity(photo),i]));
    async function scan(){
      const collected=new Map<string,string|null>();
      for(let start=0;start<pendingDates.length;start+=60){
        const batch=pendingDates.slice(start,start+60).map(({photo})=>identity(photo));
        const result=await request<{dates:(string|null)[]}>(galleryEndpoint+"/"+encodeURIComponent(slug)+"/access","POST",{
          action:"capture-dates",revision:gallery.revision,indices:batch.map(key=>positions.get(key))
        });
        if(!active)return;
        result.dates.forEach((date,i)=>collected.set(batch[i],date));
        setChecked(start+batch.length);
      }
      setDates(prev=>new Map([...prev,...collected]));
    }
    scan().catch(e=>{if(active){setSort(undefined);notify(errorText(e))}});
    return ()=>{active=false};
  },[pendingDates,gallery,slug]);
  const total = useMemo(() => libraryPhotos(gallery).length, [gallery]);
  useEffect(() => {
    select([]);
    openFolder([]);
    notify("");
  }, [gallery]);
  useEffect(() => {
    if (sort !== "recent" && sort !== "size") return;
    let active = true;
    const all = [...gallery.highlights, ...gallery.albums.flatMap((a) => a.sections.flatMap((s) => s.photos))];
    if (metadata && all.every((p) => metadata.has(identity(p)))) return;
    request<{ files: (Meta | null)[]; revision: string }>(
      galleryEndpoint + "/" + encodeURIComponent(slug) + "/access?metadata=1",
    )
      .then((res) => {
        if (!active || res.revision !== gallery.revision) return;
        const map = new Map<string, Meta>();
        res.files.forEach((file, i) => {
          if (all[i]) map.set(identity(all[i]), file ?? { bytes: 0 });
        });
        setMeta(map);
      })
      .catch((e) => {
        if (active) notify("File dates and sizes unavailable. " + errorText(e));
      });
    return () => {
      active = false;
    };
  }, [gallery, slug, sort, metadata]);
  function switchTo(id?: string, section?: number) {
    if (pending && !confirm("Discard the unsaved photo order?")) return;
    setDraft(undefined);
    setSource(id);
    setTab(section);
    select([]);
    setSort(undefined);
  }
  const shown = useMemo(() => {
    if (pending) return pending;
    const value = (p: Photo) => {
      const meta = metadata?.get(identity(p));
      if (sort === "size") return meta?.bytes ?? 0;
      if (byCapture) {
        const time=Date.parse(p.capturedAt ?? dates.get(identity(p)) ?? "");
        return Number.isFinite(time) ? (sort==="oldest"?-time:time) : -Infinity;
      }
      return Date.parse(p.addedAt || meta?.date || "") || 0;
    };
    if (!sort || sort === "custom" || pendingDates.length) return list;
    return [...list].sort(({ photo: a }, { photo: b }) =>
      sort === "name"
        ? (a.name || a.originalFilename || "").localeCompare(b.name || b.originalFilename || "", undefined, {
            numeric: true,
          })
        : value(b) - value(a),
    );
  }, [list, metadata, sort, byCapture, dates, pendingDates, pending]);
  const [boxMode,setBoxMode]=useState(false);
  const selection=usePhotoSelection(shown.map(item=>item.position),selected,select,list);
  const displayIndex=useMemo(()=>new Map(shown.map((item,i)=>[item.position,i])),[shown]);
  const selectedIds=new Set(selected);
  const picks = shown.filter((p) => selectedIds.has(p.position));
  function clearSelection(){selection.clear();setBoxMode(false)}
  useEffect(()=>{
    if(!selected.length&&!boxMode)return;
    function escape(e:KeyboardEvent){
      if(e.key==="Escape"&&!dragging&&!document.querySelector("dialog[open]")&&!e.defaultPrevented)clearSelection();
    }
    document.addEventListener("keydown",escape);
    return ()=>document.removeEventListener("keydown",escape);
  });
  const batch = (entry: Item) => (selected.includes(entry.position) ? picks : [entry]);
  const inTab = album && album.id !== HI && tab !== undefined && !isPlaceholderTab(album.sections[tab]?.name);
  async function returnToAll(entries:Item[]){
    if(!inTab || !album || tab===undefined || busy || !entries.length)return;
    openFolder([]);
    if(await save({action:"tab-photos",album:album.id,section:tab,indices:entries.map(e=>e.position),mode:"detach",deleteTab:false})){
      switchTo(album.id);
    }
  }
  const removing = album && removal?.revision === gallery.revision ? album.sections[removal.section] : undefined;
  async function finishRemoval(mode:"detach"|"delete") {
    if(!album || !removal || !removing || busy)return;
    if(mode==="delete" && !confirm("Delete "+removal.indices.length+" photo(s) from "+album.name+" and all its tabs? Files used in other events will be kept. You can undo this for 5 minutes."))return;
    const ok=await save({action:"tab-photos",album:album.id,section:removal.section,indices:removal.indices,mode,deleteTab:removal.whole});
    askRemoval(undefined);
    if(ok && removal.whole)switchTo(album.id);
  }
  async function organize(
    mode: "order" | "move" | "copy" | "remove",
    entries: Item[],
    destination?: string,
    target?: number,
    sortBy?: GallerySort,
  ) {
    if (!entries.length || busy) return;
    if(mode==="remove" && inTab && tab!==undefined){
      askRemoval({section:tab,indices:entries.map(e=>e.position),whole:false,revision:gallery.revision});
      return;
    }
    if (
      mode === "remove" &&
      !confirm(
        `Remove ${entries.length} photo(s) from ${tab !== undefined ? "this tab" : album ? "this event" : "the whole gallery"}? You can restore these photos for 5 minutes before unshared files are deleted.`,
      )
    )
      return;
    if (
      await save({
        action: "organize",
        sortBy,
        mode,
        indices: entries.map((p) => p.position),
        source,
        tab,
        destination,
        target,
      })
    ) {
      select([]);
      openFolder([]);
      cancelOrder();
      if (destination) {
        const section=gallery.albums.find(a=>a.id===destination)?.sections[target??0];
        switchTo(destination, isPlaceholderTab(section?.name)?undefined:target);
      }
    }
  }
  function rename(item: Item) {
    const name = prompt("Photo title", item.photo.name || "")?.trim();
    if (name)
      void save({ action: "rename-photo", name, index: item.index, section: item.section, album: item.album });
  }
  async function end({ active, over }: DragEndEvent) {
    window.clearTimeout(hoverTimer.current);
    drag(undefined);
    if (!over || over.id === active.id || busy) return;
    const a = active.data.current as Drag,
      b = over.data.current as Drag;
    if (pending && (a.kind !== "photo" || b.kind !== "photo")) {
      notify("Save or cancel your photo order before moving items elsewhere.");
      return;
    }
    if (a.kind === "album" && b.kind === "album") {
      await save({
        action: "order-albums",
        order: arrayMove(
          gallery.albums.map((x) => x.id),
          a.i,
          b.i,
        ),
      });
    } else if (a.kind === "tab" && b.kind === "tab" && album) {
      const next = arrayMove(album.sections, a.i, b.i);
      if (await save({ action: "move-tab", album: album.id, section: a.i, target: b.i }))
        switchTo(album.id, tab === undefined ? undefined : next.indexOf(album.sections[tab]));
    } else if (a.kind === "photo") {
      const entries = batch(list[a.i]);
      if (over.id==="album-all" || (b.kind==="album" && gallery.albums[b.i]?.id===source)) {
        await returnToAll(entries);
      } else if (b.kind === "photo") {
        const rest = shown.filter((e) => !entries.includes(e));
        const target = rest.findIndex((e) => e.position === b.i);
        if (target < 0) return;
        rest.splice(target + Number(shown.indexOf(list[a.i]) < shown.indexOf(list[b.i])), 0, ...entries);
        setSort("custom");
        setDraft({base:list, items:rest});
      } else if (b.kind === "album") await organize(source ? "move" : "copy", entries, gallery.albums[b.i].id, 0);
      else if (over.data.current?.album || album)
        await organize(source ? "move" : "copy", entries, over.data.current?.album || album?.id, b.i);
    }
  }
  const addTab = album && album.id !== HI && (
    <AddChip
      key={album.id}
      label="Add tab"
      busy={busy}
      save={async (name) => {
        const ok = await save({ action: "add-tab", name, album: album.id, section: 0 });
        if (ok) switchTo(album.id, album.sections.length);
        return ok;
      }}
    />
  );
  return (
    <DndContext
      id="gallery-organizer"
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(e) => {
        hover(undefined);
        drag(e.active.data.current as Drag);
      }}
      onDragOver={({ active, over }) => {
        window.clearTimeout(hoverTimer.current);
        if (active.data.current?.kind === "photo" && over?.data.current?.kind === "album") {
          const next = gallery.albums[over.data.current.i];
          hoverTimer.current = window.setTimeout(() => hover(next), 300);
        }
      }}
      onDragEnd={end}
      onDragCancel={() => {
        window.clearTimeout(hoverTimer.current);
        drag(undefined);
      }}
    >

      <div className="organizer-bar space-y-2" data-dragging={!!dragging}>
        {picks.length>0&&<div className="pick-bar">
          <button title="Clear selection (Esc)" aria-label="Clear selection" onClick={clearSelection}><X size={17}/></button>
          <strong>{picks.length} selected</strong>
          <button type="button" onClick={()=>setBoxMode(!boxMode)}>{boxMode?"Move photos":"Select area"}</button>
            <button disabled={busy} onClick={()=>openFolder(picks)}>Add to event</button>
            <DownloadPhotos photos={picks.map(e=>e.photo)} name={album?.name||gallery.name} label="Download ZIP"/>
            <button disabled={busy} onClick={()=>organize("remove",picks)}>Delete selected</button>
        </div>}
        {pending && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Unsaved photo order">
            <span className="text-sm">Unsaved order</span>
            <button disabled={busy} className={galleryPrimary}
              onClick={() => organize("order", shown, undefined, undefined, "custom")}>
              Save order
            </button>
            <button disabled={busy} className={galleryControl} onClick={cancelOrder}>Cancel</button>
          </div>
        )}
        <div className="organizer-row">
          <button className={galleryControl} aria-pressed={!album} onClick={() => switchTo()}>
            All photos ({total})
          </button>
          {gallery.albums.map((a, i) => (
            <Chip
              key={a.id}
              active={a === album}
              busy={busy}
              d={{ kind: "album", i, name: a.name }}
              onOpen={() => switchTo(a.id)}
              edit={(name) => save({ action: "rename-album", name, album: a.id })}
              remove={async () => {
                if (
                  confirm("Delete " + a.name + " and its unshared photos? You can restore this event for 5 minutes.") &&
                  (await save({ action: "delete-album", album: a.id }))
                )
                  switchTo();
              }}
            />
          ))}
          {gallery.highlights.length > 0 && (
            <button className={galleryControl} aria-pressed={source === HI} onClick={() => switchTo(HI, 0)}>
              Highlights
            </button>
          )}
          <AddChip
            label="Add event"
            busy={busy}
            save={async (name) => {
              const ok = await save({ action: "add-album", name });
              if (ok) switchTo(albumSlug(name));
              return ok;
            }}
          />
        </div>
        {dragging?.kind === "photo" && hovered && hovered !== album && hasGalleryTabs(hovered) ? (
          <div className="organizer-row">
            <strong>{hovered.name} →</strong>
            {hovered.sections.map((s, i) => !isPlaceholderTab(s.name) && (
              <Destination album={hovered} i={i} key={hovered.id + i} />
            ))}
          </div>
        ) : (
          showTabs && (
            <div className="organizer-row">
              <AllTab active={tab===undefined} busy={busy} onOpen={()=>switchTo(album.id)}/>
              {album.sections.map((s, i) => !isPlaceholderTab(s.name) && (
                <Chip
                  key={album.id + ":" + i + ":" + s.name}
                  active={tab === i}
                  busy={busy}
                  d={{ kind: "tab", i, name: s.name || "Photos" }}
                  onOpen={() => switchTo(album.id, i)}
                  edit={(name) => save({ action: "rename-tab", name, album: album.id, section: i })}
                  remove={() => askRemoval({section:i,indices:s.photos.map((_,index)=>index),whole:true,revision:gallery.revision})}
                />
              ))}
              {addTab}
            </div>
          )
        )}
      </div>
      {album&&<div className="event-tools">
        {album.id !== HI && cover(album)}
        {upload(album, tab ?? 0)}
        {album.id!==HI&&(gallery.layout==="direct"||(!gallery.layout&&gallery.albums.length===1))&&(
          <small className="muted w-full">Event covers appear in Events view. Change the direct gallery cover in Project settings.</small>
        )}
      </div>}
      <div className="photo-controls flex flex-wrap items-center gap-2">
        <strong>
          {album?.name || "All images"} · {shown.length} photos
        </strong>
        {!showTabs && addTab}
        <button className={galleryControl+" inline-flex items-center gap-2"} aria-pressed={boxMode} onClick={()=>setBoxMode(!boxMode)}><Scan size={16}/>{boxMode?"Move photos":"Drag to select"}</button>
        <select
          className={galleryInput}
          aria-label="Sort photos"
          disabled={busy || !!pending}
          value={sort ?? savedSort ?? ""}
          onChange={(e) => {notify(""); setSort(e.target.value as GallerySort | "")}}
        >
          <option value="">Saved order</option>
          <option value="custom">Custom order</option>
          <option value="date">Date taken · newest first</option>
          <option value="oldest">Date taken · oldest first</option>
          <option value="name">Name · A–Z</option>
          <option value="recent">Recently added</option>
          <option value="size">Size · largest first</option>
        </select>
        {!pending && (sort ?? savedSort) === "custom" && (
          <span className="text-xs">Drag photos to rearrange, then save the order.</span>
        )}
        {sort && sort !== "custom" && shown.length > 0 && (
          <button disabled={busy || !!pendingDates.length || ((sort==="size" || sort==="recent") && list.some(entry=>!metadata?.has(identity(entry.photo))))} className={galleryControl} onClick={() => organize("order", shown, undefined, undefined, sort)}>
            Save order
          </button>
        )}
        {shown.length > 0 && (
          <>
            <button
              className={galleryControl}
              onClick={() => selected.length === list.length ? clearSelection() : select(list.map((p) => p.position))}
            >
              {selected.length === list.length ? "Clear selection" : "Select all"}
            </button>
            <DownloadPhotos photos={shown.map(e=>e.photo)} name={album?.name||gallery.name} label="Download all ZIP"/>
          </>
        )}
        <small className="muted w-full">{boxMode?"Draw a box across photos. Switch to Move photos to reorder.":"Click to select · Shift-click for a range · Drag to move · Double-click to preview"}</small>
      </div>
      {byCapture && <p className="text-sm" role="status">{pendingDates.length ? "Reading camera dates · "+checked+" of "+pendingDates.length : "Photos without a capture date appear last. Save order to apply this to the gallery."}</p>}
      {message && <p>{message}</p>}
      <PhotoGrid begin={event=>{if(!busy)selection.begin(event,boxMode)}} items={shown} active={dragging?.kind === "photo" ? dragging.i : undefined} details={byCapture||!!metadata}>
        {(e) => (
          <Tile key={e.position}
            entry={e}
            busy={busy}
            checked={selectedIds.has(e.position)}
            pickIndex={displayIndex.get(e.position)!}
            meta={byCapture ? {bytes:0,capture:e.photo.capturedAt ?? dates.get(identity(e.photo))} : metadata?.get(identity(e.photo))}
            toggle={shift=>selection.toggle(e.position,shift)}
            preview={() => preview(e.photo)}
            edit={() => rename(e)}
            remove={() => organize("remove", [e])}
            folder={() => openFolder(batch(e))}
          />
        )}
      </PhotoGrid>
      {!shown.length && <p className="p-5 text-center">No photos here yet.</p>}
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="organizer-drag">
            {dragging.photo && (
              <PhotoPreview src={dragging.photo.thumb} alt="" className="size-16 rounded-lg object-cover" />
            )}
            {dragging.kind === "photo" && selected.includes(dragging.i) && picks.length > 1
              ? picks.length + " photos"
              : dragging.name}
          </div>
        )}
      </DragOverlay>
      {removal && removing && (
        <dialog className="organizer-modal space-y-4" aria-labelledby="tab-removal-title"
          ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={()=>askRemoval(undefined)}>
          <h3 id="tab-removal-title">{removal.whole ? "Delete tab" : "Remove photos from"} “{removing.name}”?</h3>
          {removal.indices.length > 0 && <p>
            {removal.indices.length} selected. {removal.whole ? "The tab will be deleted either way. " : ""}
            Keep the photos in All or delete them from this event and all its tabs. You can undo deletion for 5 minutes.
            Other events will keep their copies.
          </p>}
          <div className="flex flex-wrap gap-2">
            <button className={galleryControl} disabled={busy} onClick={()=>askRemoval(undefined)}>Cancel</button>
            <button className={galleryPrimary} disabled={busy} onClick={()=>finishRemoval("detach")}>
              {removal.whole ? (removal.indices.length ? "Remove tab, keep photos in All" : "Delete empty tab") : "Remove from this tab"}
            </button>
            {!!removal.indices.length && <button className={galleryControl+" text-red-500"} disabled={busy}
              onClick={()=>finishRemoval("delete")}>Delete from event</button>}
          </div>
        </dialog>
      )}
      {!!folder.length && (
        <dialog
          className="organizer-modal"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => openFolder([])}
        >
          <button aria-label="Close" className="float-right" onClick={() => openFolder([])}>
            <X />
          </button>
          <h3>Add {folder.length} photo(s) to…</h3>
          <p className="mb-3 text-sm">{inTab ? "Choose All in this event to remove the selection from this tab. Other destinations add a copy." : "The original stays in its current location."}</p>
          {gallery.albums.map((a) => (
            <div key={a.id} className="mb-4">
              <strong>{a.name}</strong>
              <div className="flex flex-wrap gap-2">
                {inTab && a.id===source && <button className={galleryPrimary} disabled={busy}
                  onClick={()=>returnToAll(folder)}>All</button>}
                {(a.sections.length ? a.sections : [{ name: "Photos" }]).map((s, i) => (
                  inTab && a.id===source && (isPlaceholderTab(s.name)||i===tab) ? null :
                  <button
                    key={i}
                    className={galleryControl}
                    disabled={busy}
                    onClick={() => organize("copy", folder, a.id, i)}
                  >
                    {isPlaceholderTab(s.name) ? "All" : s.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </dialog>
      )}
      {view && (
        <dialog
          className="organizer-modal"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => preview(undefined)}
        >
          <button className="float-right" onClick={() => preview(undefined)}>
            <X />
          </button>
          <h3>{imageLabel(view)}</h3>
          <p>{view.originalFilename}</p>
          <PhotoPreview
            src={view.display || view.thumb}
            alt={view.name || ""}
            className="h-[68dvh] w-full object-contain"
          />
        </dialog>
      )}
    </DndContext>
  );
}
