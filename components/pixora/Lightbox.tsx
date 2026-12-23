"use client";
import GalleryMark from "./Watermark";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from "react";
import { X, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Download, Heart, LoaderCircle, Play, Share2 } from "lucide-react";
import { Eye, EyeOff, FolderPlus } from "lucide-react";
import { useGallery } from "./GalleryProvider";
import { usePixoraUI } from "./PixoraRoot";
import { useBodyScrollLock, useFlash } from "./viewerHooks";
import { downloadOriginal, formatDate, shareLink } from "./lib/gallery";
import type { Photo } from "./lib/types";

interface Props {
    photos: Photo[];
    startIndex: number;
    onClose: () => void;
    onSlideshow: (index: number) => void;
}

// Full-screen photo viewer: arrows / keyboard navigation, click-to-zoom,
// favorite, share, download, and a hand-off to the slideshow.
export default function Lightbox({ photos, startIndex, onClose, onSlideshow }: Props) {
    const { legacy, isClient, choose, update, isHidden, isFavorite, toggleFavorite, ensureAuthorized } = useGallery();
    const { toast } = usePixoraUI();
    const { flashing, flash } = useFlash();

    // Keep adjacent display images mounted and decoded across circular navigation.
    const [position, move] = useState(startIndex);
    const wrap = (n: number) => ((n % photos.length) + photos.length) % photos.length;
    const index = wrap(position);
    const touch = useRef<{ x: number; y: number } | null>(null);
    const close = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        const previous = document.activeElement;
        close.current?.focus({ preventScroll: true });
        return () => {
            if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
        };
    }, []);
    const [zoomed, setZoomed] = useState(false);
    const [downloading, setDownloading] = useState(false);

    useBodyScrollLock();

    const photo = photos[index];
    const showNav = photos.length > 1;

    const step = useCallback(
        (dir: number) => {
            move((i) => i + dir);
            setZoomed(false);
        },
        [photos.length],
    );

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (document.querySelector(".pin-modal-overlay, dialog[open]")) return;
            if (e.key === "Escape") {
                if (zoomed) setZoomed(false);
                else onClose();
            }
            if (e.key === "ArrowLeft") step(-1);
            if (e.key === "ArrowRight") step(1);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [zoomed, step, onClose]);

    if (!photo) return null;

    const onFavorite = async () => {
        flash("favorite");
        toggleFavorite(photo);
    };

    const onDownload = async () => {
        if (!(await ensureAuthorized())) return;
        setDownloading(true);
        try {
            await downloadOriginal(photo);
        } catch {
            toast("Download failed. Please try again.");
        } finally {
            setDownloading(false);
        }
    };

    const onShare = async () => {
        flash("share");
        const result = await shareLink(location.href, photo.id || "Photo");
        if (result === "copied") toast("Link copied");
    };

    const f = (name: string) => (flashing === name ? "flash" : "");

    return (
        <div
            className="lb-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Photo viewer"
            onClick={(e) => {
                const target = e.target as HTMLElement;
                if (e.target === e.currentTarget || target.classList.contains("lb-stage")) onClose();
            }}
        >
            <div className="lb-topbar">
                <div className="lb-left">
                    <button ref={close} className="lb-icon-btn lb-back" aria-label="Back (Esc)" onClick={onClose}>
                        <X />
                    </button>
                    <div className="lb-date">{formatDate(photo.date)}</div>
                </div>

                <div className="lb-actions">
                    <button className="lb-icon-btn lb-slideshow" aria-label="Slideshow" onClick={() => onSlideshow(index)}>
                        <Play />
                    </button>

                    <button className={`lb-icon-btn lb-share ${f("share")}`} aria-label="Share" onClick={onShare}>
                        <Share2 />
                    </button>

                    {!legacy && (
                        <button className="lb-icon-btn" aria-label="Save to event" onClick={() => choose([photo])}>
                            <FolderPlus size={17} />
                        </button>
                    )}
                    {isClient && (
                        <>
                            <button
                                className="lb-icon-btn"
                                aria-label={isHidden(photo) ? "Show to guests" : "Hide from guests"}
                                title={isHidden(photo) ? "Show to guests" : "Hide from guests"}
                                onClick={() => update("hidden", [photo], !isHidden(photo))}
                            >
                                {isHidden(photo) ? <EyeOff size={17} /> : <Eye size={17} />}
                            </button>
                            <button
                                className={`lb-icon-btn lb-favorite ${isFavorite(photo) ? "active" : ""} ${f("favorite")}`}
                                aria-label="Favorite"
                                onClick={onFavorite}
                            >
                                <Heart />
                            </button>
                        </>
                    )}

                    {!legacy && (
                        <button
                            className={`lb-icon-btn lb-download ${downloading ? "loading" : ""}`}
                            aria-label="Download"
                            onClick={onDownload}
                        >
                            {downloading ? <LoaderCircle /> : <Download />}
                        </button>
                    )}
                </div>
            </div>

            <div className="lb-stage">
                {showNav && (
                    <button className="lb-nav lb-prev" aria-label="Previous photo" onClick={() => step(-1)}>
                        <ChevronLeft />
                    </button>
                )}

                <div
                    className="lb-frame"
                    onTouchStart={(e) => {
                        const point = e.touches[0];
                        touch.current = !zoomed && e.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
                    }}
                    onTouchEnd={(e) => {
                        const start = touch.current;
                        touch.current = null;
                        if (!start || !showNav || (window.visualViewport?.scale ?? 1) > 1) return;
                        const dx = e.changedTouches[0].clientX - start.x;
                        const dy = e.changedTouches[0].clientY - start.y;
                        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
                    }}
                >
                    {(showNav ? [-1, 0, 1] : [0]).map((offset) => (
                        <Slide
                            key={position + offset}
                            photo={photos[wrap(position + offset)]}
                            offset={offset}
                            zoomed={!offset && zoomed}
                            toggle={() => setZoomed((z) => !z)}
                        />
                    ))}
                </div>

                {showNav && (
                    <button className="lb-nav lb-next" aria-label="Next photo" onClick={() => step(1)}>
                        <ChevronRight />
                    </button>
                )}
            </div>

            <div className="lb-caption">
                <span aria-live="polite">
                    {index + 1} / {photos.length}
                </span>
                <p className="lb-title">{photo.name || photo.originalFilename || photo.id}</p>
                <button
                    className="lb-icon-btn"
                    aria-label={zoomed ? "Fit photo" : "Zoom in"}
                    onClick={() => setZoomed((z) => !z)}
                >
                    {zoomed ? <ZoomOut /> : <ZoomIn />}
                </button>
            </div>
        </div>
    );
}

function Slide({ photo, offset, zoomed, toggle }: { photo: Photo; offset: number; zoomed: boolean; toggle: () => void }) {
    const [loaded, setLoaded] = useState(false);
    const [failed, setFailed] = useState(false);
    const frame = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = frame.current;
        if (el && zoomed) el.scrollTo(el.clientWidth / 2, el.clientHeight / 2);
    }, [zoomed]);
    return (
        <div
            ref={frame}
            className={zoomed ? "lb-slide zoomed" : "lb-slide"}
            aria-hidden={offset !== 0}
            style={{ transform: `translate3d(${offset * 100}%,0,0)` }}
        >
            <div className="lb-canvas" onClick={toggle}>
                {!loaded && photo.thumb && <img className="lb-preview" alt="" src={photo.thumb} />}
                {failed && !offset && <span className="preview-error">Full preview unavailable</span>}
                <img
                    className="lb-image"
                    alt={photo.name || "Gallery photo"}
                    src={photo.display || photo.thumb}
                    fetchPriority={offset ? "low" : "high"}
                    decoding="async"
                    style={{ opacity: loaded ? 1 : 0 }}
                    onLoad={() => setLoaded(true)}
                    onError={() => setFailed(true)}
                />
                <GalleryMark contain />
            </div>
        </div>
    );
}
