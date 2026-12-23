"use client";
import { GalleryExpiration } from "./gallery-expiration";
import { usePhotoSelection } from "../use-photo-selection";
import { Eye, EyeOff, X } from "lucide-react";
import { GalleryShare } from "./gallery-sharing";
import { imageLabel } from "@/lib/gallery-library";
import { useState, useEffect } from "react";
import { getAllPhotos } from "@/components/pixora/lib/gallery";
import { DownloadPhotos } from "./gallery-download";
import type { Photo, Selections } from "@/components/pixora/lib/types";
import type { GalleryEdit } from "@/lib/gallery-project";
import { deleted } from "./gallery-recovery";
import type { RecoveryEntry } from "@/lib/gallery-project";
import { PhotoPreview, previewSource } from "./photo-preview";
import {
  galleryEndpoint,
  request,
  galleryInput,
  galleryPrimary,
  galleryControl,
  errorText,
} from "./gallery-upload";

type Info = Selections & {
  createdAt?: string;
  expiresAt?: string;
  remainingMs?: number;
  renewedAt?: string;
  revision: string;
  configured: boolean;
  legacy: boolean;
  ids: string[];
};
function PinField({
  name,
  path,
  configured,
  notify,
}: {
  name: string;
  path: string;
  configured: boolean;
  notify: (s: string) => void;
}) {
  const [value, edit] = useState("");
  const [saved, show] = useState("");
  const [visible, toggle] = useState(false);
  const [loading, wait] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      toggle(false);
      show("");
    }, 15000);
    return () => clearTimeout(timer);
  }, [visible]);
  async function reveal() {
    if (visible) {
      toggle(false);
      show("");
      return;
    }
    if (value) {
      toggle(true);
      return;
    }
    wait(true);
    try {
      const response = await request<{ pin: string }>(path, "POST", { action: "reveal", role: name });
      show(response.pin);
      toggle(true);
      notify("");
    } catch (e) {
      notify(errorText(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid gap-1">
      <label htmlFor={"gallery-pin-" + name} className="capitalize">
        {name} PIN
      </label>
      <div className="relative">
        <input
          id={"gallery-pin-" + name}
          type={visible ? "text" : "password"}
          className={galleryInput + " w-40 pr-11"}
          name={name}
          value={value}
          onChange={(e) => {
            edit(e.target.value);
            show("");
          }}
          readOnly={loading}
          autoComplete="new-password"
          required={!configured}
          inputMode="numeric"
          pattern="[0-9]{4}"
          placeholder={saved || (configured ? "****" : "4 digits")}
        />
        <button
          type="button"
          className="absolute inset-y-0 right-0 px-3"
          disabled={loading || (!configured && !value)}
          onClick={reveal}
          aria-label={(visible ? "Hide " : "Show ") + name + " PIN"}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}
export default function GalleryAccess({
  panel,
  url,
  studio,
  slug,
  gallery,
}: {
  panel: string;
  url: string;
  studio: string;
  slug: string;
  gallery: GalleryEdit;
}) {
  const path = galleryEndpoint + "/" + encodeURIComponent(slug) + "/access";
  const [data, set] = useState<Info>();
  const [message, notify] = useState("");
  const [generation, reset] = useState(0);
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
  async function change(body: object) {
    wait(true);
    notify("");
    try {
      const result = await request<{ undo?: RecoveryEntry }>(path, "POST", body);
      deleted(result.undo);
      set(await request<Info>(path));
      notify("Changes saved.");
    } catch (e) {
      notify(errorText(e));
    } finally {
      wait(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      {!data && !message && <p role="status">Opening {panel.toLowerCase()}…</p>}
      {data && (
        <>
          {panel === "Sharing" && (
            <GalleryShare
              key={url + generation + data.publicAccess + gallery.revision}
              path={path}
              url={url}
              studio={studio}
              title={gallery.name}
              open={!!data.publicAccess}
              configured={data.configured}
            />
          )}
          {panel === "Access & expiry" && (
            <>
              <div className="gallery-panel flex flex-wrap gap-3 items-center">
                <button
                  role="switch"
                  aria-label="Public gallery"
                  aria-checked={!!data.publicAccess}
                  disabled={busy}
                  className={data.publicAccess ? galleryPrimary : galleryControl}
                  onClick={() => {
                    if (
                      data.publicAccess ||
                      confirm(
                        "Anyone with this link will be able to view and download visible photos without a PIN. Make this gallery public?",
                      )
                    )
                      void change({ action: "visibility", visibility: data.publicAccess ? "private" : "public" });
                  }}
                >
                  {data.publicAccess ? "Public" : "Private"} · Switch to {data.publicAccess ? "private" : "public"}
                </button>
                <span>
                  {data.publicAccess
                    ? "Anyone with the link can view and download. Hidden photos stay private."
                    : data.legacy
                      ? "Legacy link access is active until you set PINs."
                      : data.configured
                        ? "PINs required to view and download."
                        : "Set all three PINs before sharing."}
                </span>
              </div>
              {!data.publicAccess && (
                <details
                  open
                  className="gallery-panel"
                  onToggle={(e) => {
                    if (!e.currentTarget.open) reset((n) => n + 1);
                  }}
                >
                  <summary>Gallery PINs {data.configured ? "" : "· Set up access"}</summary>
                  {data.legacy && (
                    <p>
                      This older gallery is still viewable by link. Save all three PINs to turn on private access.
                    </p>
                  )}
                  <p>
                    {data.configured
                      ? "Use 4 digits for new PINs. Leave a PIN empty to keep it. Changing a PIN revokes that access."
                      : "Set all three PINs before sharing. Use different 4-digit numbers."}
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
                        reset((n) => n + 1);
                        notify("PINs saved. Share them privately.");
                      } catch (e) {
                        notify(errorText(e));
                      } finally {
                        wait(false);
                      }
                    }}
                  >
                    {["client", "guest", "download"].map((name) => (
                      <PinField
                        key={name + generation}
                        name={name}
                        path={path}
                        configured={data.configured}
                        notify={notify}
                      />
                    ))}
                    <button className={galleryPrimary} disabled={busy}>
                      Save PINs
                    </button>
                    <button
                      type="button"
                      className={galleryControl}
                      disabled={busy}
                      onClick={async () => {
                        if (
                          data.configured &&
                          !confirm(
                            "Replace all three PINs? The old PINs will stop working and viewers will need to sign in again.",
                          )
                        )
                          return;
                        wait(true);
                        try {
                          await request(path, "POST", { action: "regenerate-pins" });
                          reset((n) => n + 1);
                          set({ ...data, configured: true, legacy: false });
                          notify("Three new PINs saved. Use the eye buttons to view them.");
                        } catch (e) {
                          notify(errorText(e));
                        } finally {
                          wait(false);
                        }
                      }}
                    >
                      {data.configured ? "Regenerate all three PINs" : "Generate all three PINs"}
                    </button>
                  </form>
                </details>
              )}
              <GalleryExpiration
                key={(data.expiresAt ?? "none") + (data.remainingMs ?? "")}
                data={data}
                change={change}
                busy={busy}
              />
            </>
          )}
          {panel === "Selections" && (
            <details open className="gallery-panel">
              <summary>
                Selections ·{" "}
                {!data.publicAccess && (
                  <>
                    {data.favorites.length} favourites · {data.hidden.length} hidden ·
                  </>
                )}{" "}
                {data.albums.length} personal events
              </summary>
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
                ...(data.publicAccess
                  ? []
                  : [
                      { id: "fav", name: "Favourites", email: "", photos: data.favorites },
                      { id: "hidden", name: "Hidden from guests", email: "", photos: data.hidden },
                    ]),
                ...data.albums,
              ].map((a) => (
                <details key={a.id}>
                  <summary className="cursor-pointer break-words">
                    {a.name} ({a.photos.length}) {a.email && " · " + a.email}
                  </summary>
                  <Selection name={a.name} photos={a.photos.flatMap((id) => byId.get(id) ?? [])} />
                  {a.email && (
                    <button
                      disabled={busy}
                      className={galleryControl}
                      onClick={() => {
                        if (
                          confirm(
                            "Delete " +
                              a.name +
                              " by " +
                              a.email +
                              "? Original photos will be kept. You can undo this for 5 minutes.",
                          )
                        )
                          void change({ action: "delete-selection", album: a.id });
                      }}
                    >
                      Delete personal event
                    </button>
                  )}
                </details>
              ))}
            </details>
          )}
        </>
      )}
      <p role="status">{message}</p>
    </div>
  );
}

function Selection({ name, photos }: { name: string; photos: Photo[] }) {
  const [selected, set] = useState<string[]>([]);
  const pick = usePhotoSelection(
    photos.map((p) => p.display),
    selected,
    set,
    name,
  );
  useEffect(() => {
    if (!selected.length) return;
    function clear(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) pick.clear();
    }
    document.addEventListener("keydown", clear);
    return () => document.removeEventListener("keydown", clear);
  });
  const selectedIds = new Set(selected);
  const picks = photos.filter((p) => selectedIds.has(p.display));
  return (
    <div className="my-3 space-y-3">
      <div className="flex flex-wrap gap-2">
        {!!picks.length && (
          <button aria-label="Clear selection" onClick={pick.clear}>
            <X size={17} />
          </button>
        )}
        <DownloadPhotos name={name} photos={photos} label="Download all ZIP" />
        <DownloadPhotos name={name} photos={picks} label={"Download selected (" + picks.length + ")"} />
      </div>
      <div
        data-pick-scroll
        onMouseDownCapture={(e) => pick.begin(e, true)}
        className="grid max-h-96 grid-cols-2 gap-3 overflow-auto md:grid-cols-4 xl:grid-cols-5"
      >
        {photos.map((p, i) => (
          <div data-pick={i} className="min-w-0" key={p.display}>
            <a
              href={previewSource(p.display)}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                if (e.shiftKey) {
                  e.preventDefault();
                  pick.toggle(p.display, true);
                }
              }}
            >
              <PhotoPreview
                loading="lazy"
                src={p.thumb}
                className="aspect-square w-full rounded-lg object-cover"
                alt={p.name || "Selected photo"}
              />
            </a>
            <div className="flex items-center justify-between">
              <label className="min-w-0 break-all">
                <input
                  type="checkbox"
                  checked={selectedIds.has(p.display)}
                  onChange={(e) => pick.toggle(p.display, (e.nativeEvent as MouseEvent).shiftKey)}
                />{" "}
                {imageLabel(p)}
              </label>
              <DownloadPhotos name={name} label="Download original" photos={[p]} icon />
            </div>
            <p className="break-all text-xs opacity-75">{p.originalFilename || p.original?.split("/").pop()}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
