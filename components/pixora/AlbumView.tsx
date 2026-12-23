"use client";

import {usePhotoSelection} from "../use-photo-selection";
import { usePixoraUI } from "./PixoraRoot";
import GalleryCover from "./GalleryCover";
import { Play } from "lucide-react";
import { useSearchParams } from "next/navigation";
import type { Album } from "./lib/types";
import { isPlaceholderTab, ordered } from "@/lib/gallery-library";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useGallery } from "./GalleryProvider";
import FavoritesLink from "./FavoritesLink";
import JustifiedGrid from "./JustifiedGrid";
import PhotoViewer, { useViewer } from "./PhotoViewer";
import ScrollTopButton from "./ScrollTopButton";
import SelectionToolbar from "./SelectionToolbar";
import { downloadOriginal, downloadZip, photoKey } from "./lib/gallery";

// Album page (/{client}/{albumId}) — also serves /{client}/favorites.
// Must be rendered inside <PixoraRoot> and <GalleryProvider>.
export default function AlbumView({ albumId, projectHome = false }: { albumId: string; projectHome?: boolean }) {
    const {
        path,
        gallery,
        legacy,
        isFavorite,
        isHidden,
        isClient,
        hidden,
        albums,
        choose,
        update,
        getFavorites,
        ensureAuthorized,
    } = useGallery();
    const viewer = useViewer();
    const { toast } = usePixoraUI();

    const isFavoritesView = albumId === "favorites";
    const direct = projectHome && gallery.layout === "direct";
    const combined = useMemo(() => {
        if (!direct) return;
        const photos = ordered([
            ...(gallery.albums ?? []).flatMap(a => ordered(a.sections.flatMap(s => s.photos), a.allOrder, photoKey)),
            ...(gallery.highlights ?? []),
        ], gallery.allOrder, photoKey);
        const tabs = (gallery.albums ?? []).flatMap(a =>
            a.sections.filter(s => !isPlaceholderTab(s.name)).map(section => ({ section, albumName: a.name })),
        );
        const names = new Map<string, number>();
        for (const {section} of tabs) {
            const key = section.name.trim().toLowerCase();
            names.set(key, (names.get(key) ?? 0) + 1);
        }
        const sections = tabs.map(({ section, albumName }) => ({
            name: names.get(section.name.trim().toLowerCase()) === 1 ? section.name : albumName + " · " + section.name,
            photos: section.photos,
        }));
        return { id:"", name:gallery.projectName, sections:[{name:"Photos",photos}, ...sections] } as Album;
    }, [direct,gallery]);
    const album = combined ?? (isFavoritesView ? undefined : (gallery.albums ?? []).find((a) => a.id === albumId));

    const params = useSearchParams();
    const collection = isFavoritesView ? params.get("collection") : null;
    const privateAlbum = albums.find((a) => a.id === collection);
    const hiddenView = collection === "hidden";
    const favorites = useMemo(
        () => getFavorites(hiddenView ? hidden : collection ? (privateAlbum?.photos ?? []) : undefined),
        [getFavorites, hiddenView, hidden, collection, privateAlbum],
    );
    const sections = useMemo(() => {
        if (!isFavoritesView) {
            if (!album) return [];
            const all = ordered(
                album.sections.flatMap((s) => s.photos),
                album.allOrder,
                photoKey,
            );
            return [{ name: "All", photos: all }, ...album.sections.filter(section => !isPlaceholderTab(section.name))];
        }
        const filters = [{ name: "All", photos: favorites }];
        if ((gallery.albums?.length ?? 0) > 1 || params.has("from")) {
            for (const item of gallery.albums!) {
                const keys = new Set(item.sections.flatMap((section) => section.photos.map(photoKey)));
                filters.push({ name: item.name, photos: favorites.filter((p) => keys.has(photoKey(p))) });
            }
        }
        return filters;
    }, [album, favorites, gallery.albums, isFavoritesView, params]);
    const source = params.get("from");
    const initial = isFavoritesView && source ? (gallery.albums ?? []).findIndex((a) => a.id === source) + 1 : 0;
    const [sectionIndex, setSectionIndex] = useState(initial);
    const hideTabs = sections.length <= 1;
    const albumName = isFavoritesView
        ? hiddenView
            ? "Hidden from guests"
            : privateAlbum?.name || "Favourites"
        : (album?.name ?? "");
    const currentPhotos = sections[sectionIndex]?.photos ?? [];
    const allAlbumPhotos = useMemo(
        () => (isFavoritesView ? currentPhotos : (sections[0]?.photos ?? [])),
        [isFavoritesView, currentPhotos, sections],
    );
    const count = isFavoritesView || sectionIndex > 0 ? currentPhotos.length : (album?.photoCount ?? allAlbumPhotos.length);
    const countLabel = `${count} ${count === 1 ? "Photo" : "Photos"}`;

    // Bulk-select state
    const [selectionMode, setSelectionMode] = useState(false);
    const [selectedKeys, setSelected] = useState<Set<string>>(new Set());
    const selected = useMemo(
        () => new Set(currentPhotos.flatMap((photo, i) => (selectedKeys.has(photoKey(photo)) ? [i] : []))),
        [currentPhotos, selectedKeys],
    );
    const [downloading, setDownloading] = useState(false);

    const selectedPhotos = useMemo(
        () => [...selected].map((i) => currentPhotos[i]).filter(Boolean),
        [selected, currentPhotos],
    );
    const allFavorited = selectedPhotos.length > 0 && selectedPhotos.every(isFavorite);

    const selection=usePhotoSelection(currentPhotos.map(photoKey),[...selectedKeys],keys=>setSelected(new Set(keys)),sectionIndex);
    const exitSelection = () => {
        selection.clear();
        setSelectionMode(false);
    };

    useEffect(() => {
        setSectionIndex(initial);
        setSelected(new Set());
        setSelectionMode(false);
    }, [collection, initial]);

    // Esc leaves selection mode (but not while the lightbox/slideshow owns Esc)
    useEffect(() => {
        if (!selectionMode || viewer.view.kind !== "closed") return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !document.querySelector("dialog[open],.pin-modal-overlay")) {
                e.preventDefault();
                exitSelection();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [selectionMode, viewer.view.kind]);

    const scrollToPhotos = () => document.getElementById("photosHeading")?.scrollIntoView({ block: "start" });

    // Switching tabs: swap the grid first, THEN scroll, so the page has
    // already settled to its final height (avoids a mid-scroll jump on mobile).
    const pendingScroll = useRef(false);
    useEffect(() => {
        if (pendingScroll.current) {
            pendingScroll.current = false;
            scrollToPhotos();
        }
    }, [sectionIndex]);

    const selectTab = (i: number) => {
        exitSelection();
        if (i === sectionIndex) return scrollToPhotos();
        pendingScroll.current = true;
        setSectionIndex(i);
    };

    const { openLightbox } = viewer;
    function onPhotoClick(index:number,shift:boolean){
        if(!selectionMode)return openLightbox(currentPhotos,index);
        selection.toggle(photoKey(currentPhotos[index]),shift);
    }

    const removing = isFavoritesView && !collection;
    const favoriteSelection = () => {
        update("favorites", selectedPhotos, !removing);
        exitSelection();
    };
    const show = selectedPhotos.every(isHidden);

    const downloadSelection = async () => {
        if (!(await ensureAuthorized())) return;
        if (!selectedPhotos.length) return;

        setDownloading(true);
        try {
            if (selectedPhotos.length === 1) await downloadOriginal(selectedPhotos[0]);
            else await downloadZip(selectedPhotos, `${albumName}.zip`);
        } catch {
            toast("Download failed. Please try again.");
        } finally {
            setDownloading(false);
        }
    };

    if (isFavoritesView && (collection && !hiddenView ? !privateAlbum : !isClient))
        return (
            <div style={{ padding: 90, textAlign: "center" }}>
                <FavoritesLink />
                <p>Collection unavailable. Open My events to verify your email.</p>
                <Link href={path()}>Back to gallery</Link>
            </div>
        );
    if (!isFavoritesView && !album) {
        return <h2 style={{ textAlign: "center", marginTop: 60 }}>Event not found</h2>;
    }

    const coverImage = projectHome ? gallery.coverImage || album?.coverImage : album?.coverImage;

    return (
        <>
            <FavoritesLink
                home={projectHome}
                from={projectHome ? undefined : isFavoritesView ? (source ?? undefined) : albumId}
            />
            {!isFavoritesView && (
                <GalleryCover
                    title={projectHome ? gallery.coupleNames || gallery.projectName : albumName}
                    count={projectHome ? countLabel : gallery.coupleNames || gallery.projectName}
                    focus={projectHome ? gallery.coverFocus : album?.coverFocus}
                    image={coverImage || album?.thumbnail || allAlbumPhotos[0]?.display}
                    album={!projectHome}
                    onPlay={() => allAlbumPhotos.length && viewer.openSlideshow(allAlbumPhotos)}
                    onView={scrollToPhotos}
                />
            )}

            <div className={`gallery-container${isFavoritesView ? " favorites-page" : ""}`} id="photosHeading">
                {isFavoritesView && (
                    <>
                        <div className="favorites-heading">
                            <div>
                                <p>{gallery.coupleNames || gallery.projectName}</p>
                                <h1>{albumName}</h1>
                            </div>
                            {!!currentPhotos.length && (
                                <button className="select-toggle-btn" onClick={() => viewer.openSlideshow(currentPhotos)}>
                                    <Play size={15} /> Slideshow
                                </button>
                            )}
                        </div>
                        {sections.length > 1 && (
                            <div className="favorites-filters" role="group" aria-label="Filter favourites by event">
                                {sections.map((section, i) => (
                                    <button key={i} aria-pressed={i === sectionIndex} onClick={() => selectTab(i)}>
                                        {section.name} ({section.photos.length})
                                    </button>
                                ))}
                            </div>
                        )}
                        {!currentPhotos.length && (
                            <div className="favorites-empty">
                                <p>
                                    {collection
                                        ? "No photos here yet."
                                        : favorites.length
                                          ? "No favourites in this event yet."
                                          : "Tap the heart on a photo to save it here."}
                                </p>
                                <Link href={path()}>Browse gallery →</Link>
                            </div>
                        )}
                    </>
                )}
                <div className={`gallery-toolbar ${selectionMode ? "selecting" : ""}`}>
                    <div className="gallery-tools-left">
                        {!legacy && currentPhotos.length > 0 && (
                            <SelectionToolbar
                                selectionMode={selectionMode}
                                selectedCount={selected.size}
                                removing={removing}
                                isClient={isClient}
                                show={show}
                                onVisibility={() => {
                                    update("hidden", selectedPhotos, !show);
                                    exitSelection();
                                }}
                                onSave={() => choose(selectedPhotos)}
                                onRemove={
                                    isFavoritesView && privateAlbum
                                        ? () => {
                                              update("album", selectedPhotos, false, privateAlbum.id);
                                              exitSelection();
                                          }
                                        : undefined
                                }
                                allFavorited={allFavorited}
                                downloading={downloading}
                                onStart={() => setSelectionMode(true)}
                                onCancel={exitSelection}
                                onFavorite={favoriteSelection}
                                onDownload={downloadSelection}
                            />
                        )}
                        <p id="albumCount">{countLabel}</p>
                    </div>
                    {!isFavoritesView && !hideTabs && (
                        <div id="sectionTabs" style={{ display: "flex" }}>
                            {sections.map((section, i) => (
                                <button
                                    key={section.name + i}
                                    className={i === sectionIndex ? "active" : ""}
                                    onClick={() => selectTab(i)}
                                >
                                    {section.name}
                                </button>
                            ))}
                        </div>
                    )}


                </div>

                <div className="section-header photos-heading" />

                {/* key: rebuild the grid when switching sections */}
                <JustifiedGrid
                    key={sectionIndex}
                    photos={currentPhotos}
                    selectionMode={selectionMode}
                    selected={selected}
                    onPhotoClick={onPhotoClick}
                    begin={e=>{if(selectionMode)selection.begin(e,true)}}
                />
            </div>

            <PhotoViewer view={viewer.view} setView={viewer.setView} />
            <ScrollTopButton />
        </>
    );
}
