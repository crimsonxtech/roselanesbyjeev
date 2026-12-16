"use client";
import { usePetal } from "@/components/studio-context";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { albumSlug, MAX_ALBUMS, MAX_PROJECT_PHOTOS, projectSlug } from "@/lib/gallery-project";
import {
  errorText, galleryControl as control, galleryEndpoint as endpoint, galleryPrimary as primary,
  photoStatus, prepareGalleryFiles, request, uploadGalleryPhotos, type PendingPhoto,
} from "./gallery-upload";
import { LocalGalleryPreview } from "./local-gallery-preview";

type Album = { id: string; name: string; photos: PendingPhoto[] };

const inputClass = "mt-1 block w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-neutral-100 disabled:opacity-60";

function newAlbum(): Album {
  return { id: crypto.randomUUID(), name: "", photos: [] };
}

export function GalleryProjectCreator({ onPublished, onBusy }: {
  onPublished: (path: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const petal = usePetal();
  const [projectId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState("");
  const [albums, setAlbums] = useState<Album[]>(() => [newAlbum()]);
  const [nameChecked, setNameChecked] = useState(false);
  const [busy, setBusy] = useState<"upload" | "publish" | null>(null);
  const [error, setError] = useState("");
  const allPhotos = albums.flatMap((album) => album.photos);
  const ready = allPhotos.filter((photo) => photo.state === "ready").length;
  const slug = projectSlug(name);

  function updateAlbum(id: string, update: (album: Album) => Album) {
    setAlbums((current) => current.map((album) => album.id === id ? update(album) : album));
  }

  function updatePhoto(albumId: string, photoId: string, changes: Partial<PendingPhoto>) {
    updateAlbum(albumId, (album) => ({
      ...album,
      photos: album.photos.map((photo) => photo.id === photoId ? { ...photo, ...changes } : photo),
    }));
  }

  function addFiles(event: ChangeEvent<HTMLInputElement>, albumId: string) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const photos = prepareGalleryFiles(files);
    if (allPhotos.length + photos.length > MAX_PROJECT_PHOTOS) {
      setError(`A project can contain up to ${MAX_PROJECT_PHOTOS} photos.`);
      return;
    }
    setError(files.length === photos.length ? "" : "Some files were skipped. Choose JPG, PNG, WebP, or TIFF images up to 60 MB.");
    updateAlbum(albumId, (album) => ({ ...album, photos: [...album.photos, ...photos] }));
  }

  function validateProject(album?: Album) {
    if (!slug) throw new Error("Enter a valid project name for the share link.");
    const namedAlbums = album ? albums.filter((item) => item.id === album.id || item.name.trim()) : albums;
    const slugs = namedAlbums.map((item) => albumSlug(item.name));
    if (slugs.some((value) => !value) || new Set(slugs).size !== slugs.length) {
      throw new Error("Give each album a different name. The name Favorites is reserved.");
    }
  }

  async function uploadPhotos(album: Album) {
    setError("");
    setBusy("upload");
    onBusy(true);
    try {
      validateProject(album);
      if (!nameChecked) {
        await request(`${endpoint}?name=${encodeURIComponent(name)}`);
        setNameChecked(true);
      }
      await uploadGalleryPhotos(album.photos, { project: name, album: album.name },
        (id, changes) => updatePhoto(album.id, id, changes));
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(null);
      onBusy(false);
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy("publish");
    onBusy(true);
    try {
      validateProject();
      const { path } = await request<{ path: string }>(endpoint, "POST", {
        name, projectId,
        albums: albums.map((album) => ({ name: album.name, photos: album.photos.map((photo) => photo.result) })),
      });
      onPublished(path);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(null);
      onBusy(false);
    }
  }

  return (
    <section className="space-y-6">
      <h2 className="text-lg font-semibold">Create project</h2>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      <form onSubmit={publish} className="space-y-5">
        <label className="block text-sm font-medium">
          Project name
          <input required maxLength={90} value={name} disabled={!!busy || nameChecked}
            onChange={(event) => setName(event.target.value)} className={inputClass} />
        </label>
        {slug && <p className="-mt-3 break-all text-sm text-neutral-400">Gallery link /{slug}</p>}

        <div className="grid gap-4 xl:grid-cols-2">
          {albums.map((album, index) => (
            <fieldset key={album.id} disabled={!!busy} className="space-y-3 rounded-md border border-neutral-700 p-4">
              <legend className="px-1 text-sm text-neutral-300">Album {index + 1}</legend>
              <label className="block text-sm font-medium">
                Album name
                <input required maxLength={90} placeholder={petal ? "Family portraits" : index === 0 ? "Engagement" : "Wedding"} value={album.name}
                  disabled={album.photos.some((photo) => photo.state !== "queued")}
                  onChange={(event) => updateAlbum(album.id, (item) => ({ ...item, name: event.target.value }))}
                  className={inputClass} />
              </label>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <label className="block text-sm">
                  Photos
                  <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/tiff,.tif,.tiff"
                    onChange={(event) => addFiles(event, album.id)}
                    className="mt-1 block max-w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-neutral-800 file:px-3 file:py-2 file:text-white" />
                </label>
                {albums.length > 1 && album.photos.every((photo) => photo.state === "queued") && (
                  <button type="button" className={control} onClick={() => setAlbums((current) => current.filter((item) => item.id !== album.id))}>Remove album</button>
                )}
              </div>
              {album.photos.length > 0 && (
                <button type="button" className={control} disabled={album.photos.every((photo) => photo.state === "ready")}
                  onClick={() => uploadPhotos(album)}>
                  {album.photos.some((photo) => photo.state === "failed") ? "Upload pending album photos" : "Upload album photos"}
                </button>
              )}
              {album.photos.length > 0 && (
                <ul className="max-h-56 divide-y divide-neutral-800 overflow-auto">
                  {album.photos.map((photo) => (
                    <li key={photo.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2 break-all"><LocalGalleryPreview file={photo.file} className="size-10 shrink-0" />{photo.file.name}</span>
                      <span className={photo.state === "failed" ? "text-red-300" : "text-neutral-400"}>{photoStatus(photo)}</span>
                {(photo.state === "uploading" || photo.state === "optimizing") && <progress aria-label={photo.file.name} max={100} value={photo.state === "uploading" ? photo.progress : undefined} />}
                      {(photo.state === "queued" || photo.state === "failed") && (
                        <button type="button" className={control} aria-label={`Remove ${photo.file.name}`}
                          onClick={() => updateAlbum(album.id, (item) => ({ ...item, photos: item.photos.filter((entry) => entry.id !== photo.id) }))}>Remove</button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          ))}
        </div>

        <button type="button" className={control} disabled={!!busy || albums.length >= MAX_ALBUMS}
          onClick={() => setAlbums((current) => [...current, newAlbum()])}>Add album</button>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={primary}
            disabled={!!busy || !ready || ready !== allPhotos.length || albums.some((album) => !album.photos.length)}>
            {busy === "publish" ? "Publishing…" : "Publish gallery"}
          </button>
          <span role="status" className="text-sm text-neutral-400">{ready} of {allPhotos.length} photos ready{allPhotos.length > 0 && <progress aria-label="Photos ready" max={allPhotos.length} value={ready} />}</span>
        </div>
      </form>
    </section>
  );
}
