"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import {
  albumSlug, isPhotoMime, MAX_ALBUMS, MAX_PHOTO_BYTES, MAX_PROJECT_PHOTOS, projectSlug,
  type PhotoMime, type UploadedPhoto,
} from "@/lib/gallery-project";

type Photo = {
  id: string;
  type: PhotoMime;
  file: File;
  state: "queued" | "uploading" | "optimizing" | "ready" | "failed";
  progress?: number;
  sourceUploaded?: boolean;
  result?: UploadedPhoto;
  error?: string;
};

type Album = { id: string; name: string; photos: Photo[] };

const endpoint = "/api/dashboard/gallery";
const control = "rounded-md border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800 disabled:opacity-50";
const primary = "rounded-md bg-white px-4 py-2 text-sm font-medium text-neutral-950 hover:bg-neutral-200 disabled:opacity-50";
const inputClass = "mt-1 block w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-neutral-100 disabled:opacity-60";

function newAlbum(): Album {
  return { id: crypto.randomUUID(), name: "", photos: [] };
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

async function request<T>(url: string, method = "GET", data?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    ...(data ? { body: JSON.stringify(data), headers: { "Content-Type": "application/json" } } : {}),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.error ?? "The server could not complete the request.");
  return body as T;
}

function sourceMime(file: File): PhotoMime | undefined {
  if (isPhotoMime(file.type)) return file.type;
  if (file.type && file.type !== "application/octet-stream") return undefined;
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "tif" || extension === "tiff") return "image/tiff";
}

function uploadSource(url: string, photo: Photo, onProgress: (progress: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.timeout = 600_000;
    xhr.setRequestHeader("Content-Type", photo.type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round(event.loaded * 100 / event.total));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("Cloud storage rejected the upload. Try again."));
    };
    xhr.onerror = xhr.ontimeout = () => reject(new Error("The upload could not reach cloud storage. Try again."));
    xhr.send(photo.file);
  });
}

function photoStatus(photo: Photo) {
  switch (photo.state) {
    case "failed": return photo.error;
    case "uploading": return `Uploading source (${photo.progress ?? 0}%)`;
    case "optimizing": return "Generating WebP images…";
    case "ready": return "Ready";
    case "queued": return "Queued";
  }
}

export function GalleryProjects() {
  const [projectId, setProjectId] = useState("");
  const [name, setName] = useState("");
  const [albums, setAlbums] = useState<Album[]>([]);
  const [nameChecked, setNameChecked] = useState(false);
  const [busy, setBusy] = useState<"upload" | "publish" | null>(null);
  const [error, setError] = useState("");
  const [path, setPath] = useState("");
  const [copied, setCopied] = useState(false);

  const allPhotos = albums.flatMap((album) => album.photos);
  const ready = allPhotos.filter((photo) => photo.state === "ready").length;
  const slug = projectSlug(name);

  function startProject() {
    setProjectId(crypto.randomUUID());
    setName("");
    setAlbums([newAlbum()]);
    setNameChecked(false);
    setError("");
    setCopied(false);
    setPath("");
  }

  function updateAlbum(id: string, update: (album: Album) => Album) {
    setAlbums((current) => current.map((album) => album.id === id ? update(album) : album));
  }

  function updatePhoto(albumId: string, photoId: string, changes: Partial<Photo>) {
    updateAlbum(albumId, (album) => ({
      ...album,
      photos: album.photos.map((photo) => photo.id === photoId ? { ...photo, ...changes } : photo),
    }));
  }

  function addFiles(event: ChangeEvent<HTMLInputElement>, albumId: string) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    const photos: Photo[] = [];
    for (const file of files) {
      const type = sourceMime(file);
      if (!type || !file.size || file.size > MAX_PHOTO_BYTES) continue;
      photos.push({ id: crypto.randomUUID(), file, type, state: "queued" });
    }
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
    try {
      validateProject(album);
      if (!nameChecked) {
        await request(`${endpoint}?name=${encodeURIComponent(name)}`);
        setNameChecked(true);
      }
      const queue = album.photos.filter((photo) => photo.state !== "ready");
      async function work() {
        for (let photo = queue.shift(); photo; photo = queue.shift()) {
          const source = { project: name, album: album.name, id: photo.id, type: photo.type };
          try {
            if (!photo.sourceUploaded) {
              updatePhoto(album.id, photo.id, { state: "uploading", progress: 0 });
              const { uploadUrl } = await request<{ uploadUrl: string }>(`${endpoint}/photos`, "POST", { ...source, size: photo.file.size });
              await uploadSource(uploadUrl, photo, (progress) => updatePhoto(album.id, photo.id, { progress }));
              updatePhoto(album.id, photo.id, { sourceUploaded: true });
            }
            updatePhoto(album.id, photo.id, { state: "optimizing" });
            const dimensions = await request<Pick<UploadedPhoto, "width" | "height">>(`${endpoint}/photos`, "PUT", source);
            updatePhoto(album.id, photo.id, {
              state: "ready",
              result: { id: photo.id, type: photo.type, name: photo.file.name, ...dimensions },
            });
          } catch (error) {
            updatePhoto(album.id, photo.id, { state: "failed", error: errorText(error) });
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, work));
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy("publish");
    try {
      validateProject();
      const { path } = await request<{ path: string }>(endpoint, "POST", {
        name, projectId,
        albums: albums.map((album) => ({ name: album.name, photos: album.photos.map((photo) => photo.result) })),
      });
      setPath(path);
      setAlbums([]);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setCopied(true);
    } catch {
      setError("Could not copy the link. Open the gallery to copy its address.");
    }
  }

  return (
    <section className="max-w-4xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Client galleries</h1>
        {(!projectId || path) && <button type="button" className={primary} onClick={startProject}>Create Project</button>}
      </header>

      {path && (
        <div className="space-y-3 rounded-md border border-neutral-700 p-4">
          <p role="status">{name} is published.</p>
          <div className="flex flex-wrap items-center gap-3">
            <a href={path} target="_blank" rel="noreferrer" className="underline underline-offset-4">Open gallery</a>
            <button type="button" onClick={copyLink} className={control}>{copied ? "Link copied" : "Copy link"}</button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      {projectId && !path && (
        <form onSubmit={publish} className="space-y-5">
          <label className="block text-sm font-medium">
            Project name
            <input required maxLength={90} value={name} disabled={!!busy || nameChecked}
              onChange={(event) => setName(event.target.value)} className={inputClass} />
          </label>
          {slug && <p className="-mt-3 break-all text-sm text-neutral-400">Gallery link /{slug}</p>}

          {albums.map((album, index) => (
            <fieldset key={album.id} disabled={!!busy} className="space-y-3 rounded-md border border-neutral-700 p-4">
              <legend className="px-1 text-sm text-neutral-300">Album {index + 1}</legend>
              <label className="block text-sm font-medium">
                Album name
                <input required maxLength={90} placeholder={index === 0 ? "Engagement" : "Wedding"} value={album.name}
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
                      <span className="break-all">{photo.file.name}</span>
                      <span className={photo.state === "failed" ? "text-red-300" : "text-neutral-400"}>{photoStatus(photo)}</span>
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

          <button type="button" className={control} disabled={!!busy || albums.length >= MAX_ALBUMS}
            onClick={() => setAlbums((current) => [...current, newAlbum()])}>Add album</button>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={primary}
              disabled={!!busy || !ready || ready !== allPhotos.length || albums.some((album) => !album.photos.length)}>
              {busy === "publish" ? "Publishing…" : "Publish gallery"}
            </button>
            <span role="status" className="text-sm text-neutral-400">{ready} of {allPhotos.length} photos ready</span>
          </div>
        </form>
      )}
    </section>
  );
}
