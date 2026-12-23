"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import { previewSource } from "./photo-preview";
import type { Photo } from "@/components/pixora/lib/types";
import { galleryControl, errorText } from "./gallery-upload";

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function original(p: Photo) {
  if (!p.original) throw Error("Original file unavailable for " + p.name);
  const response = await fetch(previewSource(p.original));
  if (!response.ok || !response.body) throw Error("Could not download " + (p.originalFilename || p.name));
  return response;
}
function filename(p: Photo) {
  return (p.originalFilename || decodeURIComponent(p.original!.split("/").pop()!.split("?")[0])).replace(
    /[\\/:*?"<>|]/g,
    "_",
  );
}
async function archive(photos: Photo[], name: string, progress: (n: number) => void) {
  const file = name.replace(/[\\/:*?"<>|]/g, "_") + ".zip";
  const picker = (
    window as Window & { showSaveFilePicker?: (opts: { suggestedName: string }) => Promise<FileSystemFileHandle> }
  ).showSaveFilePicker;
  const handle = picker ? await picker.call(window, { suggestedName: file }) : undefined;
  const { ZipWriter, BlobWriter } = await import("@zip.js/zip.js");
  const stream = await handle?.createWritable();
  const writer = new ZipWriter(stream ?? new BlobWriter("application/zip"), {
    level: 0,
    useWebWorkers: false,
    zip64: true,
  });
  const names = new Set<string>();
  try {
    for (const [i, p] of photos.entries()) {
      const body = await original(p);
      const entry = filename(p);
      await writer.add(names.has(entry) ? i + 1 + "/" + entry : entry, body.body!);
      names.add(entry);
      progress(i + 1);
    }
    const result = await writer.close();
    if (result instanceof Blob) save(result, file);
  } catch (e) {
    await stream?.abort().catch(() => {});
    throw e;
  }
}
export function DownloadPhotos({
  photos,
  name,
  label,
  icon = false,
}: {
  photos: Photo[];
  name: string;
  label: string;
  icon?: boolean;
}) {
  const [progress, set] = useState<number>();
  async function start() {
    set(0);
    try {
      if (icon) {
        const p = photos[0];
        save(await (await original(p)).blob(), filename(p));
      } else await archive(photos, name, set);
    } catch (e) {
      if ((e as Error).name !== "AbortError") alert(errorText(e));
    } finally {
      set(undefined);
    }
  }
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={icon ? "rounded-md p-2" : galleryControl}
      disabled={!photos.length || progress !== undefined}
      onClick={start}
    >
      {progress !== undefined ? icon ? "…" : progress + " / " + photos.length : icon ? <Download size={16} /> : label}
    </button>
  );
}
