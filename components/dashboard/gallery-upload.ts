import { uploadSource } from "./photo-upload";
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
  missingSize?: number;
  localSize?: number;
  preview?: string;
  bytes?: number;
  etag?: string;
  state: "queued" | "uploading" | "optimizing" | "ready" | "failed";
  progress?: number;
  sourceUploaded?: boolean;
  result?: UploadedPhoto;
  error?: string;
};

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export async function request<T>(url: string, method = "GET", data?: unknown, petal?: boolean): Promise<T> {
  const response = await dashboardFetch(url, {
    method,
    cache: "no-store",
    ...(data ? { body: JSON.stringify(data), headers: { "Content-Type": "application/json" } } : {}),
  }, petal);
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

export function photoStatus(photo: PendingPhoto) {
  switch (photo.state) {
    case "failed": return photo.error;
    case "uploading": return `Uploading ${photo.progress ?? 0}%`;
    case "optimizing": return "Preparing previews…";
    case "ready": return "Ready";
    case "queued": return "Waiting";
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

// FIFO limits shared by all projects in this tab. A slow preview should
// never hold a network slot, or let a large album starve a second project.
function limit(slots: number) {
  const waiting: (() => void)[] = [];
  return async function run<T>(fn: () => Promise<T>) {
    if (slots) slots--;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await fn();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else slots++;
    }
  };
}
const transfer = limit(4);
const preview = limit(3);

export async function uploadGalleryPhotos(
  photos: PendingPhoto[], destination: Destination, petal: boolean,
  changed: (checkpoint: boolean) => void,
) {
  const queue = photos.filter((photo) => !photo.result && !photo.missingSize);
  async function work() {
    while (queue.length) {
      const photo = queue.shift()!;
      const source = { ...destination, id: photo.id, type: photo.type };
      const url = galleryEndpoint + "/photos";
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const fresh = !photo.sourceUploaded;
          if (fresh) {
            await transfer(async () => {
              photo.state = "uploading";
              photo.progress = 0;
              changed(false);
              const { uploadUrl } = await request<{ uploadUrl: string }>(url, "POST", { ...source, size: photo.file.size }, petal);
              await uploadSource(uploadUrl, photo.file, photo.type, (progress) => {
                photo.progress = progress;
                changed(false);
              });
              photo.sourceUploaded = true;
              changed(true);
            });
          }
          photo.state = "optimizing";
          const dimensions = await preview(() => request<Pick<UploadedPhoto, "width" | "height" | "capturedAt">>(url, "PUT", { ...source, fresh }, petal));
          photo.result = { id: photo.id, type: photo.type, name: photo.file.name, modified:photo.file.size?photo.file.lastModified:undefined, ...dimensions };
          delete photo.error;
          photo.state = "ready";
          changed(true);
          break;
        } catch (error) {
          if (!attempt) {
            await new Promise((resolve) => setTimeout(resolve, 1200));
            continue;
          }
          photo.state = "failed";
          photo.error = errorText(error);
          changed(true);
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(7, queue.length) }, work));
}
