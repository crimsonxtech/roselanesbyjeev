"use client";
import { usePetal } from "@/components/studio-context";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { useGallery } from "./GalleryProvider";
import AlbumView from "./AlbumView";
import FavoritesLink from "./FavoritesLink";
import ScrollTopButton from "./ScrollTopButton";

// Client landing page (/{client}): cover hero, album cards, favorites.
// Must be rendered inside <PixoraRoot> and <GalleryProvider>.
export default function GalleryHome() {
    const { gallery } = useGallery();
    const albums = gallery.albums ?? [];
    return albums.length === 1 ? <AlbumView albumId={albums[0].id} projectHome /> : <AlbumList />;
}

function AlbumList() {
    const petal = usePetal();
    const { client, gallery, couple, hidden, getFavorites } = useGallery();
    const router = useRouter();

    const albums = gallery.albums ?? [];

    const favorites = getFavorites();
    const cover = favorites[0]?.thumb || gallery.coverImage;

    const openAlbum = (id: string) => router.push(`/${encodeURIComponent(client)}/${encodeURIComponent(id)}`);

    return (
        <>
            <FavoritesLink client={client} count={favorites.length} />
            <div className="hero-wrapper">
                <header id="hero">
                    <div id="heroBg" className="hero-bg" style={{ backgroundImage: `url(${gallery.coverImage})` }} />
                    <div className="overlay" />

                    <Link href="/" className="hero-logo" aria-label={petal ? "Petal Stories" : "Rose Lanes by Jeev"}>
                        <img
                            src={petal ? "/petalstories/logo.svg" : "/pixora/assets/logo.png"}
                            alt={petal ? "Petal Stories" : "Rose Lanes by Jeev"}
                        />
                    </Link>

                    <div className="hero-content">
                        <div className="hero-bottom">
                            <h1 id="coupleName">{gallery.coupleNames || gallery.projectName}</h1>

                            <button
                                id="viewGalleryBtn"
                                className="hero-btn"
                                onClick={() =>
                                    document
                                        .getElementById("albumsSection")
                                        ?.scrollIntoView({ behavior: "smooth", block: "start" })
                                }
                            >
                                View Gallery
                            </button>
                        </div>
                    </div>
                </header>
            </div>

            <main>
                <section id="albumsSection">
                    <div className="section-header">
                        <h2>Albums</h2>
                        <span id="albumsCount">{albums.length} Albums</span>
                    </div>

                    <div id="albums" className="card-row">
                        {couple && (
                            <>
                                <Link
                                    className="album-card favorites-album"
                                    href={`/${encodeURIComponent(client)}/favorites`}
                                >
                                    {cover && <img src={cover} alt="" />}
                                    <Heart className="favorites-emblem" aria-hidden />
                                    <div className="album-card-fade" />
                                    <div className="album-card-name">Favourites ({favorites.length})</div>
                                </Link>
                                <Link
                                    className="album-card favorites-album"
                                    href={`/${encodeURIComponent(client)}/favorites?collection=hidden`}
                                >
                                    {hidden.length > 0 && <img src={getFavorites(hidden)[0]?.thumb} alt="" />}
                                    <div className="album-card-fade" />
                                    <div className="album-card-name">Hidden from guests ({hidden.length})</div>
                                </Link>
                            </>
                        )}
                        {albums.map((album) => (
                            <div
                                key={album.id}
                                className="album-card"
                                role="link"
                                tabIndex={0}
                                onClick={() => openAlbum(album.id)}
                                onKeyDown={(e) => e.key === "Enter" && openAlbum(album.id)}
                            >
                                {(album.thumbnail || album.coverImage) && (
                                    <img loading="lazy" src={album.thumbnail || album.coverImage || ""} alt="" />
                                )}
                                <div className="album-card-fade" />
                                <div className="album-card-name">{album.name}</div>
                            </div>
                        ))}
                    </div>
                </section>
            </main>

            <ScrollTopButton />
        </>
    );
}
