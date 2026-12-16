import { dashboardFetch } from "./studio";
import { isPhotoMime, MAX_PHOTO_BYTES, type PhotoMime, type UploadedPhoto } from "@/lib/gallery-project";

export const galleryEndpoint = "/api/dashboard/gallery";
export const galleryControl = "rounded-md border border-neutral-700 px-3 py-2 text-sm hover:bg-neutral-800 disabled:opacity-50";
export const galleryPrimary = "rounded-md bg-white px-4 py-2 text-sm font-medium text-neutral-950 hover:bg-neutral-200 disabled:opacity-50";
export const galleryInput = "rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 disabled:opacity-60";

export type PendingPhoto = {
  id: string;
  type: PhotoMime;
  file: File;
  state: "queued" | "uploading" | "optimizing" | "ready" | "failed";
  progress?: number;
  sourceUploaded?: boolean;
  result?: UploadedPhoto;
  error?: string;
};

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export async function request<T>(url: string, method = "GET", data?: unknown): Promise<T> {
  const response = await dashboardFetch(url, {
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

function uploadSource(url: string, photo: PendingPhoto, onProgress: (progress: number) => void) {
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

export function photoStatus(photo: PendingPhoto) {
  switch (photo.state) {
    case "failed": return photo.error;
    case "uploading": return `Uploading source (${photo.progress ?? 0}%)`;
    case "optimizing": return "Generating WebP images…";
    case "ready": return "Ready";
    case "queued": return "Queued";
  }
}

export function prepareGalleryFiles(files: File[]) {
  return files.flatMap((file): PendingPhoto[] => {
    const type = sourceMime(file);
    if (!type || !file.size || file.size > MAX_PHOTO_BYTES) return [];
    return [{ id: crypto.randomUUID(), file, type, state: "queued" }];
  });
}

type Destination = { project: string; album: string; existing?: boolean };

export async function uploadGalleryPhotos(
  photos: PendingPhoto[],
  destination: Destination,
  update: (id: string, changes: Partial<PendingPhoto>) => void,
) {
  const queue = photos.filter((photo) => photo.state !== "ready");
  const results = new Map(photos.flatMap((photo) => photo.result ? [[photo.id, photo.result] as const] : []));
  async function work() {
    for (let photo = queue.shift(); photo; photo = queue.shift()) {
      const source = { ...destination, id: photo.id, type: photo.type };
      try {
        if (!photo.sourceUploaded) {
          update(photo.id, { state: "uploading", progress: 0 });
          const { uploadUrl } = await request<{ uploadUrl: string }>(`${galleryEndpoint}/photos`, "POST", { ...source, size: photo.file.size });
          await uploadSource(uploadUrl, photo, (progress) => update(photo.id, { progress }));
          update(photo.id, { sourceUploaded: true });
        }
        update(photo.id, { state: "optimizing" });
        const dimensions = await request<Pick<UploadedPhoto, "width" | "height">>(`${galleryEndpoint}/photos`, "PUT", source);
        const result = { id: photo.id, type: photo.type, name: photo.file.name, ...dimensions };
        results.set(photo.id, result);
        update(photo.id, { state: "ready", result });
      } catch (error) {
        update(photo.id, { state: "failed", error: errorText(error) });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, work));
  return photos.flatMap((photo) => {
    const result = results.get(photo.id);
    return result ? [result] : [];
  });
}
