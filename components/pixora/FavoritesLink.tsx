import Link from "next/link";
import { LogOut, EyeOff, Heart, FolderHeart } from "lucide-react";
import { useGallery } from "./GalleryProvider";
export default function FavoritesLink({ client }: { client: string; count: number; active?: boolean }) {
    const { legacy, couple, choose, logout, favorites, hidden } = useGallery();
    if (legacy) return null;
    const base = "/" + encodeURIComponent(client) + "/favorites";
    return (
        <nav className="favorites-link" aria-label="Gallery selections">
            {couple && (
                <>
                    <Link href={base} aria-label="Favourites">
                        <Heart size={17} />
                        <span>Favourites</span> {favorites.length}
                    </Link>
                    <Link href={base + "?collection=hidden"} aria-label="Hidden from guests">
                        <EyeOff size={17} />
                        <span>Hidden</span> {hidden.length}
                    </Link>
                </>
            )}
            <button onClick={() => choose([])} aria-label="My albums">
                <FolderHeart size={18} /> My albums
            </button>
            <button onClick={logout} aria-label="Sign out">
                <LogOut size={16} />
            </button>
        </nav>
    );
}
