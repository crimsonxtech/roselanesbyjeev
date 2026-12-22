import Link from "next/link";
import { Heart } from "lucide-react";

export default function FavoritesLink({ client, count, active = false }: {
    client: string;
    count: number;
    active?: boolean;
}) {
    return (
        <Link className="favorites-link" href={active ? "#photosHeading" : `/${encodeURIComponent(client)}/favorites`}
            aria-current={active ? "page" : undefined}>
            <Heart size={17} fill={count ? "currentColor" : "none"} aria-hidden />
            Favourites ({count})
        </Link>
    );
}
