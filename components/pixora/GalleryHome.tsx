"use client";
import GalleryMark from "./Watermark";
import GalleryCover, { coverPosition } from "./GalleryCover";
import { ArrowUpRight } from "lucide-react";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";

import { useGallery } from "./GalleryProvider";
import AlbumView from "./AlbumView";
import FavoritesLink from "./FavoritesLink";
import ScrollTopButton from "./ScrollTopButton";

// Client landing page (/{client}): cover hero, album cards, favorites.
// Must be rendered inside <PixoraRoot> and <GalleryProvider>.
export default function GalleryHome() {
    const { gallery } = useGallery();
    const albums = gallery.albums ?? [];
    if (gallery.layout === "direct") return <AlbumView albumId="" projectHome />;
    return gallery.layout !== "albums" && albums.length === 1 ? <AlbumView albumId={albums[0].id} projectHome /> : <AlbumList />;
}

function AlbumList() {
    const { gallery, path, legacy, publicAccess } = useGallery();

    const albums = gallery.albums ?? [];

    return (
        <>
            <FavoritesLink home />
            <GalleryCover
                title={gallery.coupleNames || gallery.projectName}
                focus={gallery.coverFocus}
                image={gallery.coverImage || albums[0]?.coverImage}
                count={legacy || publicAccess ? "Photo collection" : "Private collection"}
                onView={() => document.getElementById("albumsSection")?.scrollIntoView()}
            />
            <main id="albumsSection">
                <div className="section-header">
                    <h2>Albums</h2>
                    <span>{String(albums.length).padStart(2, "0")}</span>
                </div>
                <div id="albums">
                    {albums.map((album, i) => {
                        const image = album.coverImage || album.thumbnail || album.sections[0]?.photos[0]?.thumb;
                        const count = album.photoCount ?? album.sections.reduce((n, s) => n + s.photos.length, 0);
                        return (
                            <Link key={album.id} href={path(album.id)} className="album-card" prefetch={false}>
                                <div className="card-frame">
                                    {image && (
                                        <img
                                            style={{ objectPosition: coverPosition(album.coverFocus) }}
                                            loading="lazy"
                                            src={image}
                                            alt=""
                                        />
                                    )}
                                    {image && <GalleryMark />}
                                    <span>{String(i + 1).padStart(2, "0")}</span>
                                </div>
                                <div className="card-details">
                                    <div>
                                        <h3>{album.name}</h3>
                                        <p>
                                            {count.toLocaleString()} {count === 1 ? "photo" : "photos"}
                                        </p>
                                    </div>
                                    <ArrowUpRight />
                                </div>
                            </Link>
                        );
                    })}
                </div>
            </main>
            <ScrollTopButton />
        </>
    );
}
