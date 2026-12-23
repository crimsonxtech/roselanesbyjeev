"use client";

import { Download, Share2, Heart, Eye, EyeOff, FolderPlus } from "lucide-react";
import { useGallery } from "./GalleryProvider";
import { usePixoraUI } from "./PixoraRoot";
import { downloadOriginal, shareLink } from "./lib/gallery";
import type { Photo } from "./lib/types";

// Favorite / share / download bar shown on hover over a thumbnail.
export default function PhotoActions({ photo }: { photo: Photo }) {
    const { legacy, isClient, choose, update, isHidden, isFavorite, toggleFavorite, ensureAuthorized } = useGallery();
    const { toast } = usePixoraUI();
    const fav = isFavorite(photo);

    return (
        <div className="photo-actions" onClick={(e) => e.stopPropagation()}>
            {!legacy && (
                <button className="photo-action-btn" aria-label="Save to album" onClick={() => choose([photo])}>
                    <FolderPlus size={17} />
                </button>
            )}
            {isClient && (
                <>
                    <button
                        className="photo-action-btn"
                        aria-label={isHidden(photo) ? "Show to guests" : "Hide from guests"}
                        title={isHidden(photo) ? "Show to guests" : "Hide from guests"}
                        onClick={() => update("hidden", [photo], !isHidden(photo))}
                    >
                        {isHidden(photo) ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                    <button
                        className={`photo-action-btn fav-btn ${fav ? "active" : ""}`}
                        aria-label="Favorite"
                        onClick={async (e) => {
                            e.preventDefault();
                            e.stopPropagation();

                            toggleFavorite(photo);
                        }}
                    >
                        <Heart size={17} fill={fav ? "currentColor" : "none"} />
                    </button>
                </>
            )}

            <button
                className="photo-action-btn share-btn"
                aria-label="Share"
                onClick={async (e) => {
                    e.stopPropagation();
                    const result = await shareLink(location.href, photo.name || "Photo");
                    if (result === "copied") toast("Link copied");
                }}
            >
                <Share2 size={17} />
            </button>

            {!legacy && (
                <button
                    className="photo-action-btn download-btn"
                    aria-label="Download"
                    onClick={async (e) => {
                        e.stopPropagation();
                        if (!(await ensureAuthorized())) return;
                        await downloadOriginal(photo).catch(() => toast("Could not download the photo. Try again."));
                    }}
                >
                    <Download size={17} />
                </button>
            )}
        </div>
    );
}
