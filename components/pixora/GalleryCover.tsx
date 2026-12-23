"use client";

import { ArrowDown, Play } from "lucide-react";

export default function GalleryCover({
    title,
    image,
    count,
    album,
    onView,
    onPlay,
}: {
    title: string;
    image?: string;
    count: string;
    album?: boolean;
    onView: () => void;
    onPlay?: () => void;
}) {
    return (
        <header id="hero" className={album ? "album-hero" : undefined}>
            {image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img id="heroBg" src={image} fetchPriority="high" alt="" />
            )}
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
