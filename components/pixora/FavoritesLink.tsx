import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, LogOut, EyeOff, Heart, FolderHeart, Info } from "lucide-react";
import { usePetal } from "@/components/studio-context";
import { useGallery } from "./GalleryProvider";
import { getAllPhotos, photoKey } from "./lib/gallery";
export default function FavoritesLink({ home, from }: { home?: boolean; from?: string }) {
    const { publicAccess, email, legacy, isClient, choose, logout, favorites, hidden, path, preview, gallery, createdAt, expiresAt, remainingMs, renewedAt } =
        useGallery();
    const petal = usePetal();
    const [info, setInfo] = useState(false);
    const filter: Record<string, string> = from ? { from } : {};
    const date = (value: string) => new Date(value).toLocaleString();

    return (
        <>
            <nav className="favorites-link" aria-label="Gallery selections">
                {home ? (
                    <Link className="gallery-brand" href="/">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={petal ? "/petalstories/logo-pink.svg" : "/brand/logo.svg"}
                            alt={petal ? "Petal Stories" : "Roselanes by Jeev"}
                        />
                    </Link>
                ) : (
                    <Link id="backBtn" href={path()} aria-label="Back to gallery">
                        <ArrowLeft size={19} />
                        <span>Gallery</span>
                    </Link>
                )}
                {isClient && (
                    <>
                        <Link href={path("favorites", filter)} aria-label="Favourites">
                            <Heart size={17} />
                            <span>Favourites</span> {favorites.length}
                        </Link>
                        <Link href={path("favorites", { ...filter, collection: "hidden" })} aria-label="Hidden from guests">
                            <EyeOff size={17} />
                            <span>Hidden</span> {hidden.length}
                        </Link>
                    </>
                )}
                {!legacy && (
                    <button onClick={() => choose([])} aria-label="My events">
                        <FolderHeart size={18} /> <span>My events</span>
                    </button>
                )}
                {home && (
                    <button onClick={() => setInfo(true)} aria-label="Gallery information">
                        <Info size={18} />
                    </button>
                )}
                {!legacy && !preview && (!publicAccess || email) && (
                    <button onClick={logout} aria-label="Sign out">
                        <LogOut size={16} />
                    </button>
                )}
            </nav>
            {info && (
                <dialog
                    ref={(el) => {
                        if (el && !el.open) el.showModal();
                    }}
                    onCancel={() => setInfo(false)}
                    className="pin-modal-box personal"
                    aria-label="Gallery information"
                >
                    <button className="pin-modal-close" aria-label="Close" onClick={() => setInfo(false)}>
                        ✕
                    </button>
                    <h2>{gallery.coupleNames || gallery.projectName}</h2>
                    <p>{petal ? "Petal Stories" : "Roselanes by Jeev"}</p>
                    <p>
                        {new Set(getAllPhotos(gallery).map(photoKey)).size} photos · {gallery.albums?.length ?? 0} events
                    </p>
                    <p>Created · {createdAt ? date(createdAt) : "Date unavailable"}</p>
                    <p>
                        {expiresAt && Date.parse(expiresAt) <= Date.now() ? "Expired" : "Active"} ·{" "}
                        {remainingMs?"Expiration paused": expiresAt ? "Expires " + date(expiresAt) : "No expiration"}
                    </p>
                    {renewedAt && <p>Last renewed · {date(renewedAt)}</p>}
                </dialog>
            )}
        </>
    );
}
