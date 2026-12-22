import type { Gallery, Photo } from "./types";

// Highlights + every photo of every album section, flattened.
export function getAllPhotos(gallery: Gallery): Photo[] {
    const all: Photo[] = [...(gallery.highlights ?? [])];

    (gallery.albums ?? []).forEach((album) =>
        (album.sections ?? []).forEach((section) =>
            (section.photos ?? []).forEach((photo) => all.push(photo))
        )
    );

    return all;
}

// The JSON has no guaranteed `id`, so fall back to the URLs.
export function photoKey(photo: Photo): string {
    return photo.id || photo.original || photo.display || photo.thumb;
}

export function formatDate(value?: string): string {
    if (!value) return "";
    const date = new Date(value);
    if (isNaN(date.getTime())) return "";

    return date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
    });
}

// ── Download & share ─────────────────────────────────────────────────

function triggerDownload(href: string, filename: string) {
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
}

// Downloads the full-resolution original, keeping the filename from the URL.
export async function downloadOriginal(photo: Photo) {
    const src = photo.original || photo.display;
    const filename = photo.originalFilename || (photo.name || photo.id || "photo") + ".jpg";

    try {
        const response = await fetch(src);
        if (!response.ok) throw new Error("Failed to fetch image");

        const url = URL.createObjectURL(await response.blob());
        triggerDownload(url, filename);
        URL.revokeObjectURL(url);
    } catch (err) {
        console.error("Download failed:", err);
        triggerDownload(src, filename); // fallback
    }
}

export async function shareLink(
    url: string,
    title = ""
): Promise<"shared" | "cancelled" | "copied"> {
    if (navigator.share) {
        try {
            await navigator.share({ title, url });
            return "shared";
        } catch (err) {
            if ((err as Error).name === "AbortError") return "cancelled";
            // otherwise fall through to clipboard
        }
    }

    await navigator.clipboard.writeText(url);
    return "copied";
}

// Zips photos in the browser and downloads one file. Needs permissive CORS
// on the R2 bucket (same requirement as before).
export async function downloadZip(
    photos: Photo[],
    zipName = "photos.zip",
    onProgress: (done: number, total: number) => void = () => {}
) {
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();

    for (let i = 0; i < photos.length; i++) {
        const photo = photos[i];
        const url = photo.original || photo.display;

        try {
            const res = await fetch(url);
            if (!res.ok) throw new Error("Failed to fetch image");
            const blob = await res.blob();
            const ext = "jpg";
            const filename = photo.originalFilename ?? `${photo.name || "photo-" + (i + 1)}.${ext}`;
            zip.file(zip.file(filename) ? `${i + 1}/${filename}` : filename, blob);
        } catch (err) {
            console.warn("Could not fetch for zip (likely CORS):", url, err);
        }

        onProgress(i + 1, photos.length);
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const href = URL.createObjectURL(blob);
    triggerDownload(href, zipName);
    URL.revokeObjectURL(href);
}
