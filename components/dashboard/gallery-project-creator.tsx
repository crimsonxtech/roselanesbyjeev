"use client";

import {Image as CoverIcon} from "lucide-react";
import { albumSlug, MAX_ALBUMS, MAX_PROJECT_PHOTOS, projectSlug } from "@/lib/gallery-project";
import { galleryControl as control, galleryEndpoint, galleryInput, galleryPrimary, photoStatus, prepareGalleryFiles } from "./gallery-upload";
import { matchOriginals, addUnique, newAlbum, type GalleryJobs, type Job, type UploadAlbum } from "./gallery-jobs";
import {previewDraft} from "./gallery-draft-preview";
import { PhotoPreview } from "./photo-preview";
import { GalleryFilePicker } from "./gallery-file-picker";
import { LocalGalleryPreview } from "./local-gallery-preview";

export function GalleryProjectCreator({ store, job, onPublished }: {
  store: GalleryJobs;
  job: Job;
  onPublished: (path: string) => void;
}) {
  const { albums, running, target } = job;
  const all = albums.flatMap(a => a.photos);
  const ready = all.filter(p => p.result).length;
  const slug = projectSlug(job.link || job.name);
  const failed = all.filter(p => p.state === "failed");
  const canSkip = ready > 0 && ready + failed.length === all.length && albums.every(a => a.photos.some(p => p.result));

  function publish(skipFailed: boolean) {
    if (skipFailed && !window.confirm(`Publish ${ready} ready photos and leave out ${failed.length} failed? Stored originals will remain in cloud storage. This closes the draft.`)) return;
    try {
      validate();
      void store.publish(job, skipFailed, onPublished);
    } catch (error) {
      job.error = (error as Error).message;
      store.update(job);
    }
  }

  function validate(album?: UploadAlbum) {
    if (target) return;
    const names = albums.filter(a => !album || a === album || a.name.trim()).map(a => albumSlug(a.name));
    if (!job.name.trim() || !slug) throw Error("Enter a project name and a valid gallery link.");
    if (names.some(n => !n) || new Set(names).size !== names.length)
      throw Error("Give each event a unique name. Favorites is reserved.");
  }

  function start(album: UploadAlbum, retryIds?: Set<string>) {
    try {
      validate(album);
      void store.upload(job, album, retryIds);
    } catch (error) {
      job.error = (error as Error).message;
      store.update(job);
    }
  }

  function recover(album: UploadAlbum) {
    void store.run(job, async () => {
      validate(album);
      await store.check(job);
      const found = await store.scan(job, album);
      if (!found.length) { job.error = "No additional originals found."; return; }
      if (found.length + all.length > MAX_PROJECT_PHOTOS) throw Error("Too many photos to restore together.");
      if (window.confirm(`Found ${found.length} unlinked originals. These may include older uploads. Add them to the queue for review? Original filenames and order are unavailable.`))
        album.photos.push(...found);
    });
  }

  return (
    <section className="space-y-5">
      <h2 className="text-lg font-semibold">{target ? job.name + " · " + albums[0].name : "Create project"}</h2>
      {job.recovered && !failed.length && <p className="text-sm">Recovered from storage. Ready photos already have both previews. If any originals are missing, select the full event again to match files. Review the order before publishing.</p>}
      {job.error && !failed.some(p => p.error === job.error) && <p role="alert" className="text-sm text-red-300">{job.error}</p>}
      {failed.length > 0 && (
        <section className="space-y-3 rounded-xl border border-red-400/50 p-4" aria-label="Failed photos">
          <h3 className="font-semibold">Failed photos ({failed.length}) · {ready} ready</h3>
          {albums.map(album => {
            const issues = album.photos.filter(p => p.state === "failed");
            if (!issues.length) return null;
            const retryable = issues.filter(p => !p.missingSize);
            return <div key={album.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{album.name}</strong>
                <button className={control} disabled={running || !retryable.length}
                  onClick={() => start(album, new Set(retryable.map(p => p.id)))}>Retry failed photos</button>
              </div>
              <ul className="max-h-72 divide-y divide-neutral-400/30 overflow-auto">
                {issues.map(p => {
                  const query = new URLSearchParams({
                    project: job.link || job.name, album: target ? album.id : album.name, existing: String(!!target),
                    id: p.id, type: p.type, studio: store.petal ? "petalstories" : "roselanes",
                  });
                  return <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                    {p.file.size ? <LocalGalleryPreview file={p.file} className="size-16 shrink-0" /> :
                      p.sourceUploaded && <PhotoPreview src={p.preview || galleryEndpoint + "/photos?" + query}
                        alt="" loading="lazy" className="size-16 shrink-0" />}
                    <div className="min-w-0 flex-1 break-words text-sm">
                      <strong>{p.file.name}</strong>
                      <p>{p.missingSize ? "Reselect this file below to retry." :
                        p.error?.includes("under 80 megapixels") ? "Preview failed. Retry to check the dimensions and file format." : p.error}</p>
                    </div>
                    <button className={control} disabled={running || !!p.missingSize}
                      onClick={() => start(album, new Set([p.id]))}>Retry</button>
                  </li>;
                })}
              </ul>
            </div>;
          })}
          {!target && <button className={galleryPrimary} disabled={running || !canSkip}
            onClick={() => publish(true)}>Skip failed photos and publish {ready}</button>}
          {!target && !canSkip && <p className="text-sm">Finish pending uploads and ensure each event has a ready photo first.</p>}
        </section>
      )}
      {!target && <label className="block text-sm">Project name
        <input required maxLength={90} value={job.name} disabled={running || job.checked}
          onChange={e => { job.name = e.target.value; store.update(job); }} className={galleryInput + " mt-1 block w-full"} />
      </label>}
      {!target && <>
        <label className="block text-sm">Custom gallery link
          <input maxLength={90} value={job.link ?? ""} disabled={running || job.checked}
            placeholder={projectSlug(job.name) || "your-gallery"} className={galleryInput+" mt-1 block w-full"}
            onChange={e=>{ job.link=e.target.value; job.error=""; store.update(job); }}/>
          <span className="block break-all text-xs mt-2">
            {slug ? "Gallery link /"+slug : "Choose a valid, available link."} {job.checked?"Link locked for this upload.":"Leave blank to use the project name. The link locks when uploads start."}
          </span>
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Photo organization">
          {[true,false].map(direct=><button key={String(direct)} type="button" aria-pressed={!!job.direct===direct}
            className={!!job.direct===direct?galleryPrimary:control}
            disabled={running||job.checked||albums.length!==1||!!job.recovered}
            onClick={()=>{if (!!job.direct===direct)return;job.direct=direct;albums[0].name=direct?"Photos":"";store.update(job)}}>
            {direct?"Direct upload":"Organize into events"}
          </button>)}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" role="switch" disabled={running} checked={!!job.publicAccess}
            onChange={e=>{job.publicAccess=e.target.checked;store.update(job)}}/>
          {job.publicAccess?"Public · Anyone with the link can view and download":"Private · Three PINs generated on publish"}
        </label>
      </>}
      <div className="grid gap-4 xl:grid-cols-2">
        {albums.map((album, i) => (
          <fieldset key={album.id} disabled={running} className="min-w-0 space-y-3 rounded-xl border border-neutral-700 p-4">
            <legend className="px-1 text-sm">{target ? "Section " + (target.section + 1) : job.direct ? "Photos" : "Event " + (i + 1)}</legend>
            {!target && !job.direct && <label className="block text-sm">Event name
              <input maxLength={90} placeholder={store.petal ? "Family portraits" : i ? "Wedding" : "Engagement"}
                value={album.name} disabled={album.photos.some(p => p.sourceUploaded)}
                onChange={e => { album.name = e.target.value; store.update(job); }} className={galleryInput + " mt-1 block w-full"} />
            </label>}
            <div className="space-y-2">
              <GalleryFilePicker disabled={running}
                label={job.recovered || album.photos.some(p => p.missingSize) ? "Select all event photos again" : "Add photos"}
                onChange={e => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  void store.run(job, async () => {
                    const selected = prepareGalleryFiles(files);
                    const valid = await matchOriginals(album.photos, selected);
                    const missing = album.photos.some(p => p.missingSize);
                    const next = [...album.photos];
                    addUnique(next, valid);
                    if (missing) next.length = album.photos.length;
                    if (all.length + next.length - album.photos.length > MAX_PROJECT_PHOTOS)
                      job.error = "A project can contain up to 5,000 photos.";
                    else {
                      album.photos = next;
                      job.error = selected.length === files.length ? "" : "Some files were skipped. Use JPG, PNG, WebP or TIFF up to 60 MB.";
                    }
                  });
                }} />
              {album.photos.length > 0 && (
                <p className="text-sm" role="status">
                  {album.photos.filter(p => p.sourceUploaded).length} in storage · {album.photos.filter(p => !p.sourceUploaded && !p.missingSize).length} to upload
                  {album.photos.some(p => p.missingSize) && " · Reselect missing files"}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {album.photos.length > 0 && <button className={galleryPrimary}
                disabled={!target && album.photos.every(p => p.result)} onClick={() => start(album)}>
                {running ? "Working…" : target ? "Resume and add to event" : job.recovered ? "Resume event" : job.direct ? "Upload photos" : "Upload event photos"}
              </button>}
              <button className={control} onClick={() => recover(album)}>Recover uploads</button>
              {albums.length > 1 && !album.photos.length && <button className={control}
                onClick={() => { job.albums.splice(i, 1); store.update(job); }}>Remove event</button>}
            </div>
            {!target&&album.photos.length>0&&(
              <p className="muted break-all">{job.direct?"Gallery cover":"Event cover"} · {album.photos.find(photo=>photo.id===album.coverId)?.file.name||"First ready photo"}</p>
            )}
            <ul className="max-h-56 divide-y divide-neutral-800 overflow-auto">
              {album.photos.map(p => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  {p.preview && <PhotoPreview src={p.preview} alt="" loading="lazy" className="size-10 shrink-0" />}
                  {!p.preview && !!p.file.size && <LocalGalleryPreview file={p.file} className="size-10 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate" title={p.file.name}>{p.file.name}</span>
                  <span className={p.state === "failed" ? "text-red-300" : "text-neutral-400"}>
                    {p.missingSize ? "Reselect file" : p.sourceUploaded && p.state === "queued" ? "In storage" : photoStatus(p)}
                  </span>
                  {!target&&<button type="button" className="draft-cover" title={album.coverId===p.id?"Use first ready photo":"Use as cover"}
                    aria-label={"Use "+p.file.name+" as cover"} aria-pressed={album.coverId===p.id}
                    onClick={()=>{album.coverId=album.coverId===p.id?undefined:p.id;store.update(job)}}>
                    <CoverIcon size={15}/>{album.coverId===p.id?"Cover":"Set cover"}
                  </button>}
                  {!p.result && <button className={control} onClick={() => {
                    if(album.coverId===p.id)delete album.coverId;
                    album.photos = album.photos.filter(item => item !== p);
                    store.update(job);
                  }}>Remove</button>}
                </li>
              ))}
            </ul>
          </fieldset>
        ))}
      </div>
      {!target && <div className="flex flex-wrap items-center gap-3">
        {!job.direct && <button className={control} disabled={running || albums.length >= MAX_ALBUMS}
          onClick={() => { job.direct=false; albums.push(newAlbum()); store.update(job); }}>Add event</button>}
        <button type="button" className={control} disabled={!ready} onClick={()=>{try{previewDraft(job,store.petal)}catch(e){job.error=(e as Error).message;store.update(job)}}}>Preview ready photos</button>
        <button className={galleryPrimary} disabled={running || ready !== all.length || albums.some(a => !a.photos.length)}
          onClick={() => publish(false)}>Publish gallery</button>
        <span className="text-sm">{ready} of {all.length} photos ready</span>
      </div>}
    </section>
  );
}
