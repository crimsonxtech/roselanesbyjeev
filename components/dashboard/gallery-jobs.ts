import { projectSlug, type GalleryEdit, type PhotoSource } from "@/lib/gallery-project";
import { errorText, galleryEndpoint, request, uploadGalleryPhotos, type PendingPhoto } from "./gallery-upload";

export type UploadAlbum = { coverId?: string; id: string; name: string; photos: PendingPhoto[] };
export type Job = {
  id: string;
  name: string;
  link?: string;
  direct?: boolean;
  publicAccess?: boolean;
  albums: UploadAlbum[];
  target?: { section: number; revision: string };
  recovered?: boolean;
  checking?: string;
  saved?: number;
  checked?: boolean;
  running?: boolean;
  error?: string;
};

export function newAlbum(): UploadAlbum {
  return { id: crypto.randomUUID(), name: "", photos: [] };
}

export function addUnique(photos: PendingPhoto[], incoming: PendingPhoto[]) {
  const key = (p: PendingPhoto) => JSON.stringify([p.file.name, p.missingSize ?? p.localSize ?? p.file.size, p.file.lastModified]);
  const seen = new Map(photos.map(p => [key(p), p]));
  for (const p of incoming) {
    const match = seen.get(key(p));
    if (match?.missingSize) {
      match.file = p.file;
      delete match.missingSize;
      match.state = "queued";
    } else if (!match) {
      photos.push(p);
      seen.set(key(p), p);
    }
  }
}

// Single PUT R2 objects use the MD5 of the original bytes as their ETag.
// Hash only same-size candidates, one at a time to bound browser memory.
export async function matchOriginals(existing: PendingPhoto[], incoming: PendingPhoto[]) {
  const sizes = new Map<number, PendingPhoto[]>();
  for (const p of existing) {
    if (!p.bytes || !p.sourceUploaded) continue;
    const group = sizes.get(p.bytes) ?? [];
    group.push(p);
    sizes.set(p.bytes, group);
  }
  const fresh: PendingPhoto[] = [];
  for (const p of incoming) {
    const group = sizes.get(p.file.size);
    if (!group) {
      fresh.push(p);
      continue;
    }
    const { default: SparkMD5 } = await import("spark-md5");
    const hash = SparkMD5.ArrayBuffer.hash(await p.file.arrayBuffer());
    const match = group.find(item => item.etag?.toLowerCase() === hash);
    if (match) {
      match.file = p.file;
      if (match.result) match.result.name = p.file.name;
    } else if (group.some(item => !item.etag?.match(/^[a-f0-9]{32}$/i))) {
      throw Error("Some stored files have no comparable checksum. Select only missing photos with different sizes.");
    } else fresh.push(p);
  }
  return fresh;
}

// Persist metadata only. Browsers require the user to reselect local originals
// after a reload. A successful R2 PUT does not require the local file again.
function serialize(job: Job) {
  return JSON.stringify(job, (key, value) => {
    if (key === "file") return { name: value.name, size: value.size, lastModified: value.lastModified };
    if (key !== "checking" && key !== "running" && key !== "progress") return value;
  });
}

function restore(raw: string) {
  const job: Job = JSON.parse(raw);
  for (const album of job.albums) {
    for (const p of album.photos) {
      const { name, size, lastModified } = p.file;
      p.localSize = p.localSize || size;
      if (!p.sourceUploaded) p.missingSize = p.missingSize || size;
      p.file = new File([], name, { type: p.type, lastModified });
      // Earlier versions reset failed rows to queued but kept their errors.
      p.state = p.result ? "ready" : p.state === "failed" || p.error ? "failed" : "queued";
    }
  }
  return job;
}

function warn(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

export class GalleryJobs {
  jobs: Job[] = [];
  listeners = new Set<() => void>();
  revision = 0;
  storageError = false;
  private timer?: number;
  private pending = new Set<Job>();
  private prefix: string;
  constructor(readonly petal: boolean, user: string) {
    this.prefix = "gallery-v1:" + user + ":" + Number(petal) + ":";
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(this.prefix)) continue;
        const job = restore(localStorage.getItem(key)!);
        if (key === this.prefix + job.id) this.jobs.push(job);
      }
    } catch {
      this.storageError = true;
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  snapshot = () => this.revision;
  private flush = () => {
    for (const job of this.pending) {
      try {
        localStorage.setItem(this.prefix + job.id, serialize(job));
      } catch {
        this.storageError = true;
      }
    }
    this.pending.clear();
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.revision++;
    this.listeners.forEach(fn => fn());
  };

  update(job?: Job, defer = false) {
    if (job) this.pending.add(job);
    if (defer) {
      this.timer ??= window.setTimeout(this.flush, 250);
      return;
    }
    if (this.jobs.some(j => j.running)) {
      window.addEventListener("beforeunload", warn);
      window.addEventListener("pagehide", this.flush);
    } else {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", this.flush);
    }
    this.flush();
  }

  remove(job: Job) {
    this.jobs = this.jobs.filter(j => j !== job);
    this.pending.delete(job);
    try { localStorage.removeItem(this.prefix + job.id); } catch { this.storageError = true; }
    this.update();
  }

  async run(job: Job, task: () => Promise<void>) {
    if (job.running) return;
    job.running = true;
    job.error = "";
    this.update(job);
    try {
      await task();
    } catch (error) {
      job.error = errorText(error);
    } finally {
      delete job.checking;
      job.running = false;
      this.update(this.jobs.includes(job) ? job : undefined);
    }
  }

  async check(job: Job) {
    if (job.target || job.checked) return;
    const slug = projectSlug(job.link || job.name);
    if (!slug || this.jobs.some(j => j !== job && projectSlug(j.link || j.name) === slug))
      throw Error("That gallery link is unavailable. Choose a different link.");
    await request(galleryEndpoint + "?name=" + encodeURIComponent(job.link || job.name), "GET", undefined, this.petal);
    job.checked = true;
  }

  async recover(slug: string, folders: string[]) {
    if (this.jobs.some(j => projectSlug(j.link || j.name) === slug)) throw Error("Open the existing draft to continue.");
    const job: Job = {
      id: crypto.randomUUID(), name: slug, recovered: true,
      albums: folders.map(name => ({ ...newAlbum(), name })),
    };
    this.jobs.push(job);
    await this.run(job, async () => {
      await this.check(job);
      for (const album of job.albums) {
        album.photos = await this.scan(job, album);
        this.update(job);
      }
    });
    return job;
  }

  async scan(job: Job, album: UploadAlbum) {
    type Stored = PhotoSource & { name: string; preview?: string; bytes: number; etag?: string; complete: boolean };
    type Size = { width: number; height: number };
    const destination = { project: job.link || job.name, album: job.target ? album.id : album.name, existing: !!job.target };
    const url = galleryEndpoint + "/photos";
    const { photos } = await request<{ photos: Stored[] }>(url, "POST", { ...destination, scan: true }, this.petal);
    const local = new Map(album.photos.map(p => [p.id, p]));
    const added: PendingPhoto[] = [];
    const check: PendingPhoto[] = [];
    for (const stored of photos) {
      const { id, name, type, preview, bytes, etag, complete } = stored;
      let p = local.get(id);
      if (!p) {
        p = { id, type, file: new File([], name), state: "queued" };
        added.push(p);
      }
      Object.assign(p, { preview, bytes, etag, sourceUploaded: true });
      delete p.missingSize;
      if (!complete && p.result) {
        delete p.result;
        p.state = "queued";
      }
      if (complete && !p.result) check.push(p);
    }
    // Keep each request bounded even on a 5,000-photo project. If a
    // batch fails, the normal resume path rechecks R2 before conversion.
    for (let i = 0; i < check.length; i += 64) {
      const batch = check.slice(i, i + 64);
      job.checking = `Checking saved previews · ${i} of ${check.length}`;
      this.update();
      const sizes = await request<Record<string, Size | null>>(url, "POST", {
        ...destination, dimensions: batch.map(p => p.id),
      }, this.petal).catch(() => null);
      if (!sizes) {
        job.error = "Some previews could not be checked. Resume to check them again.";
        continue;
      }
      for (const p of batch) {
        const size = sizes[p.id];
        if (!size) continue;
        p.result = { id: p.id, type: p.type, name: p.file.name, ...size };
        p.state = "ready";
        delete p.error;
      }
    }
    delete job.checking;
    return added;
  }

  publish(job: Job, skipFailed: boolean, onPublished: (path: string) => void) {
    return this.run(job, async () => {
      if (job.target) throw Error("This gallery has already been published.");
      const albums = job.albums.map(album => ({
        name: album.name,
        coverId: album.photos.find(p => p.id === album.coverId)?.result?.id,
        photos: album.photos.flatMap(photo => {
          if (photo.result) return [photo.result];
          if (skipFailed && photo.state === "failed") return [];
          throw Error("Finish the remaining uploads before publishing.");
        }),
      }));
      if (albums.some(a => !a.photos.length)) throw Error("Each event needs at least one ready photo.");
      const { path } = await request<{ path: string }>(galleryEndpoint, "POST", {
        layout:job.direct===undefined?undefined:job.direct?"direct":"albums", name: job.name, link: job.link || undefined, projectId: job.id, albums,
      }, this.petal);
      if (job.publicAccess) {
        await request(galleryEndpoint + path + "/access", "POST", {action:"visibility", visibility:"public", projectId:job.id}, this.petal);
      }
      this.remove(job);
      onPublished(path);
    });
  }

  upload(job: Job, album: UploadAlbum, retryIds?: Set<string>) {
    return this.run(job, async () => {
      await this.check(job);
      const target = job.target;
      const endpoint = galleryEndpoint + "/" + encodeURIComponent(job.name);
      if (album.photos.some(p => p.missingSize || (p.sourceUploaded && !p.result && !retryIds))) {
        await this.scan(job, album);
        this.update(job);
      }
      if (target) {
        const current = await request<GalleryEdit>(endpoint, "GET", undefined, this.petal);
        const linked = new Set([...current.highlights, ...current.albums.flatMap(a => a.sections.flatMap(s => s.photos))].map(p => p.id));
        const previous = album.photos.length;
        album.photos = album.photos.filter(p => !linked.has(p.id));
        job.saved = (job.saved ?? 0) + previous - album.photos.length;
        if (previous !== album.photos.length) {
          window.dispatchEvent(new CustomEvent("gallery-saved", { detail: { slug: job.name, gallery: current } }));
        }
        if (current.revision !== target.revision && album.photos.length &&
            !window.confirm("This gallery changed. Check the event and section before continuing. Add the remaining photos here?"))
          throw Error("Upload paused. Reload the gallery to review it.");
        target.revision = current.revision;
      }

      const remaining = album.photos.filter(p => !p.missingSize && (!retryIds || retryIds.has(p.id)));
      while (remaining.length) {
        const batch = remaining.splice(0, target ? 24 : remaining.length);
        await uploadGalleryPhotos(batch, {
          project: job.link || job.name, album: target ? album.id : album.name, existing: !!target,
        }, this.petal, persist => this.update(persist ? job : undefined, true));
        if (!target) break;
        const photos = batch.flatMap(p => p.result ? [p.result] : []);
        if (!photos.length) break;
        const gallery = await request<GalleryEdit>(endpoint, "PATCH", {
          revision: target.revision, action: "add-photos", album: album.id, section: target.section, photos,
        }, this.petal);
        target.revision = gallery.revision;
        job.saved = (job.saved ?? 0) + photos.length;
        const saved = new Set(photos.map(p => p.id));
        album.photos = album.photos.filter(p => !saved.has(p.id));
        window.dispatchEvent(new CustomEvent("gallery-saved", { detail: { slug: job.name, gallery } }));
        this.update(job);
      }
      if (target && !album.photos.length) this.remove(job);
      else if (album.photos.some(p => !p.result)) job.error = album.photos.find(p => p.state === "failed")?.error || "Select the remaining files and resume.";
    });
  }
}
