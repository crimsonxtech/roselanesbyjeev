"use client";

import { usePetal } from "@/components/studio-context";
import { useSearchParams } from "next/navigation";
import { ordered } from "@/lib/gallery-library";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useGallery } from "./GalleryProvider";
import FavoritesLink from "./FavoritesLink";
import JustifiedGrid from "./JustifiedGrid";
import PhotoViewer, { useViewer } from "./PhotoViewer";
import ScrollTopButton from "./ScrollTopButton";
import SelectionToolbar from "./SelectionToolbar";
import { useContentProtection } from "./useContentProtection";
import { downloadOriginal, downloadZip, photoKey } from "./lib/gallery";

// Album page (/{client}/{albumId}) — also serves /{client}/favorites.
// Must be rendered inside <PixoraRoot> and <GalleryProvider>.
export default function AlbumView({ albumId, projectHome = false }: { albumId: string; projectHome?: boolean }) {
    const petal = usePetal();
    const {
        path,
        gallery,
        legacy,
        isFavorite,
        isHidden,
        couple,
        hidden,
        albums,
        choose,
        update,
        getFavorites,
        ensureAuthorized,
    } = useGallery();
    const viewer = useViewer();

    useContentProtection();

    const isFavoritesView = albumId === "favorites";
    const album = isFavoritesView ? undefined : (gallery.albums ?? []).find((a) => a.id === albumId);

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
            return [{ name: "All", photos: all }, ...album.sections];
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
    const count = isFavoritesView ? currentPhotos.length : (album?.photoCount ?? allAlbumPhotos.length);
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

    const exitSelection = () => {
        setSelectionMode(false);
        setSelected(new Set());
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
            if (e.key === "Escape") {
                e.preventDefault();
                exitSelection();
            }
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [selectionMode, viewer.view.kind]);

    const scrollToPhotos = () =>
        document.getElementById("photosHeading")?.scrollIntoView({ behavior: "smooth", block: "start" });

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

    const onPhotoClick = (index: number) => {
        if (!selectionMode) return viewer.openLightbox(currentPhotos, index);

        setSelected((prev) => {
            const next = new Set(prev);
            const key = photoKey(currentPhotos[index]);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    };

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
        } finally {
            setDownloading(false);
        }
    };

    if (isFavoritesView && (collection && !hiddenView ? !privateAlbum : !couple))
        return (
            <div style={{ padding: 90, textAlign: "center" }}>
                <FavoritesLink />
                <p>Collection unavailable. Open My albums to verify your email.</p>
                <Link href={path()}>Back to gallery</Link>
            </div>
        );
    if (!isFavoritesView && !album) {
        return <h2 style={{ textAlign: "center", marginTop: 60 }}>Album not found</h2>;
    }

    const coverImage = projectHome ? gallery.coverImage || album?.coverImage : album?.coverImage;

    return (
        <>
            <FavoritesLink
                home={projectHome}
                from={projectHome ? undefined : isFavoritesView ? (source ?? undefined) : albumId}
            />
            {!projectHome && (
                <Link id="backBtn" href={path()}>
                    ←
                </Link>
            )}

            {!isFavoritesView && (
                <div className="hero-wrapper">
                    <header id="hero" className="album-hero">
                        <div
                            id="heroBg"
                            className="hero-bg"
                            style={coverImage ? { backgroundImage: `url("${coverImage}")` } : undefined}
                        />
                        <div className="overlay" />
                        {projectHome && (
                            <Link href="/" className="hero-logo">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={petal ? "/petalstories/logo.svg" : "/pixora/assets/logo.png"}
                                    alt={petal ? "Petal Stories" : "Roselanes by Jeev"}
                                />
                            </Link>
                        )}

                        <div className="hero-content">
                            {/* Top-right slideshow button */}
                            <button
                                id="playBtn"
                                className="play-btn"
                                aria-label="Play slideshow"
                                onClick={() => allAlbumPhotos.length && viewer.openSlideshow(allAlbumPhotos)}
                            >
                                ▶
                            </button>

                            {/* Bottom content */}
                            <div className="hero-bottom">
                                <h1 id="albumTitle">
                                    {projectHome ? gallery.coupleNames || gallery.projectName : albumName}
                                </h1>

                                <button id="viewPhotosBtn" className="hero-btn" onClick={scrollToPhotos}>
                                    View Photos
                                </button>
                            </div>
                        </div>
                    </header>
                </div>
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
                                    ▶ Slideshow
                                </button>
                            )}
                        </div>
                        {sections.length > 1 && (
                            <div className="favorites-filters" role="group" aria-label="Filter favourites by album">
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
                                          ? "No favourites in this album yet."
                                          : "Tap the heart on a photo to save it here."}
                                </p>
                                <Link href={path()}>Browse gallery →</Link>
                            </div>
                        )}
                    </>
                )}
                <div className={`gallery-toolbar ${selectionMode ? "selecting" : ""}`}>
                    {!legacy && currentPhotos.length > 0 && (
                        <SelectionToolbar
                            selectionMode={selectionMode}
                            selectedCount={selected.size}
                            removing={removing}
                            couple={couple}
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

                    {!isFavoritesView && (
                        <div id="sectionTabs" style={{ display: hideTabs ? "none" : "flex" }}>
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

                    <p id="albumCount">{countLabel}</p>
                </div>

                <div className="section-header photos-heading" />

                {/* key: rebuild the grid when switching sections */}
                <JustifiedGrid
                    key={sectionIndex}
                    photos={currentPhotos}
                    selectionMode={selectionMode}
                    selected={selected}
                    onPhotoClick={onPhotoClick}
                />
            </div>

            <PhotoViewer view={viewer.view} setView={viewer.setView} />
            <ScrollTopButton />
        </>
    );
}
