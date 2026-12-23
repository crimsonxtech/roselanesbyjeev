"use client";
import GalleryMark from "./Watermark";

/* eslint-disable @next/next/no-img-element */
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useGallery } from "./GalleryProvider";
import PhotoActions from "./PhotoActions";
import type { Photo } from "./lib/types";

const ROW_GAP = 6;

// Row height used for the last, incomplete row so one leftover photo isn't
// stretched edge to edge.
const targetRowHeight = (vw: number) => (vw < 600 ? 170 : vw < 1000 ? 225 : 300);
const maxPerRow = (vw: number) => (vw < 768 ? 2 : vw < 1024 ? 3 : 4);

interface Item {
    photo: Photo;
    index: number;
    aspect: number;
}

interface Props {
    photos: Photo[];
    selectionMode: boolean;
    selected: Set<number>;
    onPhotoClick: (index: number,shift:boolean) => void;
    begin:React.MouseEventHandler<HTMLDivElement>;
}

// Justified (Google-Photos-style) rows: every full row is stretched so the
// photos exactly fill the container width.
function JustifiedGrid({ photos, selectionMode, selected, onPhotoClick, begin }: Props) {
    const {gallery:{design}}=useGallery();
    const gap=design?.gap??ROW_GAP;
    const grid=design?.grid??"Justified";
    const ref = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 0, viewport: 0 });

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;

        const measure = () =>
            setSize((prev) => {
                const next = { width: el.clientWidth, viewport: window.innerWidth };
                return prev.width === next.width && prev.viewport === next.viewport ? prev : next;
            });

        measure();

        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const rows = useMemo(() => {
        if (!size.width) return [];

        const max = grid==="Story"?1:maxPerRow(size.viewport);
        const ratio = {Justified:0,Portrait:0.8,Square:1,Landscape:1.5,Story:0}[grid];
        const out: { items: Item[]; height: number }[] = [];
        let row: Item[] = [];
        let aspectSum = 0;

        const flush = (fill: boolean) => {
            const gaps = (row.length - 1) * gap;
            out.push({
                items: row,
                height: ratio ? (size.width-(max-1)*gap)/max/ratio : Math.min((size.width - gaps) / aspectSum, fill ? Infinity : targetRowHeight(size.viewport)),
            });
            row = [];
            aspectSum = 0;
        };

        photos.forEach((photo, index) => {
            const aspect = ratio || (photo.width || 1600) / (photo.height || 1067);
            row.push({ photo, index, aspect });
            aspectSum += aspect;
            if (row.length >= max || (!ratio && aspectSum * targetRowHeight(size.viewport) >= size.width)) flush(true);
        });

        if (row.length) flush(false);
        return out;
    }, [photos, size, grid, gap]);

    return (
        <div id="photoGrid" onMouseDownCapture={begin} onDragStart={e=>e.preventDefault()} style={{gap,userSelect:selectionMode?"none":undefined}} ref={ref} className={selectionMode ? "selecting" : ""}>
            {!photos.length && <h2>No Photos</h2>}

            {rows.map((row, r) => (
                <div className="row" key={r} style={{ height: row.height, gap }}>
                    {row.items.map(({ photo, index, aspect }) => (
                        <Thumbnail
                            key={index}
                            photo={photo}
                            index={index}
                            width={row.height * aspect}
                            height={row.height}
                            selectionMode={selectionMode}
                            isSelected={selected.has(index)}
                            onPhotoClick={onPhotoClick}
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}

// Hovering a photo should never re-render the rest of a large album.
function Thumbnail({
    photo,
    index,
    width,
    height,
    selectionMode,
    isSelected,
    onPhotoClick,
}: {
    photo: Photo;
    index: number;
    width: number;
    height: number;
    selectionMode: boolean;
    isSelected: boolean;
    onPhotoClick: (index: number,shift:boolean) => void;
}) {
    const { isHidden, isFavorite } = useGallery();
    const [active, setActive] = useState(false);
    return (
        <div
            data-pick={index}
            className={`photo ${isSelected ? "selected" : ""}`}
            style={{ width }}
            onMouseEnter={() => setActive(true)}
            onMouseLeave={(e) => {
                if (!e.currentTarget.contains(document.activeElement)) setActive(false);
            }}
            onFocus={() => setActive(true)}
            onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setActive(false);
            }}
        >
            <button
                className="open-photo"
                onClick={e => onPhotoClick(index,e.shiftKey)}
                aria-pressed={selectionMode ? isSelected : undefined}
                aria-label={`${selectionMode ? "Select" : "Open"} photo ${index + 1}`}
            >
                <img loading="lazy" decoding="async" src={photo.thumb || photo.display} alt={photo.name || ""} />
                <GalleryMark width={width} height={height} />
                {isHidden(photo) && <span className="hidden-label">Hidden from guests</span>}
                {isFavorite(photo) && (
                    <span className="saved-mark" aria-label="Favourite">
                        ♥
                    </span>
                )}
                {selectionMode && <span className="check-photo">{isSelected && "✓"}</span>}
            </button>
            {!selectionMode && active && <PhotoActions photo={photo} />}
        </div>
    );
}

export default memo(JustifiedGrid);
