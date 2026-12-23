"use client";
import {useGallery} from "./GalleryProvider";
import GalleryMark from "./Watermark";

import type { CoverFocus } from "./lib/types";
import { ArrowDown, Play } from "lucide-react";

export default function GalleryCover({
    title,
    image,
    focus,
    count,
    album,
    onView,
    onPlay,
}: {
    title: string;
    image?: string;
    focus?: CoverFocus;
    count: string;
    album?: boolean;
    onView: () => void;
    onPlay?: () => void;
}) {
    const {gallery:{design}} = useGallery();
    const art = <>
        {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img style={{ objectPosition: coverPosition(focus) }} id="heroBg" src={image} fetchPriority="high" alt="" />
        )}
        {image && <GalleryMark />}
    </>;
    return (
        <header id="hero" className={album ? "album-hero" : undefined}>
            {design?.cover==="Split" || design?.cover==="Journal" ? <div className="cover-art">{art}</div> : art}
            <div className="cover-type">
                <p className="folio-label">{count}</p>
                <h1 id={onPlay ? "albumTitle" : "coupleName"}>{title}</h1>
            </div>
            <div className="cover-actions">
                {onPlay && (
                    <button className="play-btn" aria-label="Play slideshow" onClick={onPlay}>
                        <Play size={17} />
                    </button>
                )}
                <button id={onPlay ? "viewPhotosBtn" : "viewGalleryBtn"} className="hero-btn" onClick={onView}>
                    {onPlay ? "View photos" : "Explore albums"} <ArrowDown size={17} />
                </button>
            </div>
        </header>
    );
}

export function coverPosition(focus?: CoverFocus) {
    return focus ? `${focus.x}% ${focus.y}%` : undefined;
}
