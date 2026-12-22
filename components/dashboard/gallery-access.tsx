"use client";
import { useState, useEffect } from "react";
import { getAllPhotos } from "@/components/pixora/lib/gallery";
import type { Selections } from "@/components/pixora/lib/types";
import type { GalleryEdit } from "@/lib/gallery-project";
import { PhotoPreview, previewSource } from "./photo-preview";
import {
  galleryEndpoint,
  request,
  galleryInput,
  galleryPrimary,
  galleryControl,
  errorText,
} from "./gallery-upload";

type Info = Selections & { revision: string; configured: boolean; legacy: boolean; ids: string[] };
export default function GalleryAccess({ slug, gallery }: { slug: string; gallery: GalleryEdit }) {
  const path = galleryEndpoint + "/" + encodeURIComponent(slug) + "/access";
  const [data, set] = useState<Info>();
  const [message, notify] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    request<Info>(path)
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) notify(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [path, gallery.revision]);
  if (data && data.revision !== gallery.revision)
    return <p>Gallery changed. Reload the gallery to see current selections.</p>;
  const photos = getAllPhotos({ ...gallery, projectName: gallery.name, coverImage: gallery.cover || "" });
  const byId = new Map(data?.ids.map((id, i) => [id, photos[i]]));
  return (
    <div className="space-y-3 rounded-xl border p-4 text-sm">
      <h3 className="font-semibold">Gallery access &amp; selections</h3>
      {data && (
        <>
          {data.legacy && (
            <p>This older gallery is still viewable by link. Save all three PINs to turn on private access.</p>
          )}
          <p>
            {data.configured
              ? "Leave a PIN empty to keep it. Changing a PIN revokes that access."
              : "Set all three PINs before sharing. Use different 4–8 digit numbers."}
          </p>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              wait(true);
              try {
                await request(path, "POST", { action: "pins", ...Object.fromEntries(new FormData(form)) });
                set({ ...data, configured: true, legacy: false });
                form.reset();
                notify("PINs saved. Share them privately.");
              } catch (e) {
                notify(errorText(e));
              } finally {
                wait(false);
              }
            }}
          >
            {["couple", "guest", "download"].map((name) => (
              <label className="grid gap-1 capitalize" key={name}>
                {name} PIN
                <input
                  className={galleryInput + " w-36"}
                  name={name}
                  autoComplete="off"
                  required={!data.configured}
                  inputMode="numeric"
                  pattern="[0-9]{4,8}"
                  maxLength={8}
                  placeholder={data.configured ? "Unchanged" : "4–8 digits"}
                />
              </label>
            ))}
            <button className={galleryPrimary} disabled={busy}>
              Save PINs
            </button>
          </form>
          <button
            className={galleryControl}
            onClick={() =>
              request<Info>(path)
                .then(set)
                .catch((e) => notify(errorText(e)))
            }
          >
            Refresh selections
          </button>
          {[
            { id: "fav", name: "Couple favourites", email: "", photos: data.favorites },
            { id: "hidden", name: "Hidden from guests", email: "", photos: data.hidden },
            ...data.albums,
          ].map((a) => (
            <details key={a.id}>
              <summary className="cursor-pointer break-words">
                {a.name} ({a.photos.length}) {a.email && " · " + a.email}
              </summary>
              <div className="mt-3 grid max-h-96 grid-cols-3 gap-3 overflow-auto md:grid-cols-6">
                {a.photos.map((id) => {
                  const p = byId.get(id);
                  return (
                    p && (
                      <a
                        key={id}
                        href={previewSource(p.display)}
                        target="_blank"
                        rel="noreferrer"
                        className="break-all text-xs"
                      >
                        <PhotoPreview
                          loading="lazy"
                          src={p.thumb}
                          className="aspect-square w-full rounded-lg object-cover"
                          alt={p.name || "Selected photo"}
                        />
                        {p.originalFilename || p.name}
                      </a>
                    )
                  );
                })}
              </div>
            </details>
          ))}
        </>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
