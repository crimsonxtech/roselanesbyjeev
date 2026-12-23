"use client";
import { useState } from "react";
import { Copy, Share2 } from "lucide-react";
import { projectSlug, type GalleryEdit, type GalleryOperation } from "@/lib/gallery-project";
import { galleryInput, galleryPrimary, galleryControl, errorText, request } from "./gallery-upload";

export function GalleryPresentation({
  gallery,
  slug,
  busy,
  save,
}: {
  gallery: GalleryEdit;
  slug: string;
  busy: boolean;
  save: (op: GalleryOperation) => Promise<boolean>;
}) {
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const direct = gallery.layout ? gallery.layout === "direct" : gallery.albums.length === 1;
  const single = gallery.albums.length <= 1;
  const next = projectSlug(link);
  const current = gallery.links?.[0] || slug;
  return (
    <details className="gallery-panel text-sm">
      <summary>Link & layout · {direct ? "Direct photos" : "Albums"}</summary>
      <div className="space-y-4 mt-3">
        <p className="break-all">Client link /{current}</p>
        <form
          className="flex flex-wrap gap-2 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save({ action: "link", link: next })) setLink("");
          }}
        >
          <label className="grid gap-1">
            Custom link
            <input
              className={galleryInput}
              maxLength={90}
              placeholder="gallery-name"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
          </label>
          <button disabled={busy || !next || next === current || next === slug} className={galleryPrimary}>
            Save link
          </button>
        </form>
        <p>
          {link &&
            (next && next !== current && next !== slug ? "New link /" + next + ". " : "Choose a different link. ")}
          Previous links will still work.
        </p>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await save({
                action: "layout",
                layout: direct ? "albums" : "direct",
                name: direct && single ? name.trim() || gallery.albums[0]?.name : undefined,
              })
            )
              setName("");
          }}
        >
          {direct && single && (
            <label className="grid gap-1">
              Album name
              <input
                className={galleryInput}
                maxLength={90}
                required={!gallery.albums.length}
                placeholder={gallery.albums[0]?.name || "Album name"}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <button disabled={busy} className={galleryControl}>
            {direct ? (single ? "Show as one album" : "Restore albums") : "Switch to direct photos"}
          </button>
        </form>
        <p>
          {direct
            ? "Visitors see one photo grid. Albums and tabs are preserved in the dashboard."
            : "Direct view combines photos into one grid without deleting albums or tabs."}
        </p>
      </div>
    </details>
  );
}

export function GalleryShare({
  path,
  url,
  title,
  studio,
  open,
  configured,
}: {
  path: string;
  url: string;
  title: string;
  studio: string;
  open: boolean;
  configured: boolean;
}) {
  const [text, edit] = useState("");
  const [status, notify] = useState("");
  const [loading, wait] = useState(false);
  async function prepare() {
    wait(true);
    notify("");
    try {
      const lines = [
        "Hello!",
        "",
        "Your gallery “" + title + "” is ready. We hope you enjoy reliving these moments!",
        url,
        "",
      ];
      if (!open) {
        const pins = await Promise.all(
          ["client", "guest", "download"].map((role) =>
            request<{ pin: string }>(path, "POST", { action: "reveal", role }),
          ),
        );
        lines.push(
          "Client PIN: " + pins[0].pin + " (keep private)",
          "Guest PIN: " + pins[1].pin,
          "Download PIN: " + pins[2].pin,
          "",
          "Please share only the gallery link and guest PIN with guests.",
          "",
        );
      }
      edit([...lines, "With love,", studio].join("\n"));
    } catch (e) {
      notify(errorText(e));
    } finally {
      wait(false);
    }
  }
  async function share(copy: boolean) {
    try {
      if (copy) await navigator.clipboard.writeText(text);
      else await navigator.share({ text });
      notify(copy ? "Message copied." : "Shared.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") notify("Select the message and copy it manually.");
    }
  }
  return (
    <details
      className="gallery-panel"
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          edit("");
          notify("");
        }
      }}
    >
      <summary>Share with client</summary>
      <div className="mt-3 space-y-3">
        {!open && !configured ? (
          <p>Save the gallery PINs before preparing a client message.</p>
        ) : !text ? (
          <button className={galleryControl} disabled={loading} onClick={prepare}>
            {open ? "Prepare message" : "Prepare message with all three PINs"}
          </button>
        ) : (
          <>
            {!open && <p>For the client only. This message contains private PINs.</p>}
            <textarea
              className={galleryInput + " w-full"}
              aria-label="Client message"
              rows={12}
              value={text}
              onChange={(e) => edit(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <button className={galleryPrimary + " inline-flex items-center gap-2"} onClick={() => share(true)}>
                <Copy size={16} /> Copy message
              </button>
              {typeof navigator.share === "function" && (
                <button
                  className={galleryControl + " inline-flex items-center gap-2"}
                  onClick={() => share(false)}
                >
                  <Share2 size={16} /> Share
                </button>
              )}
              <button
                className={galleryControl}
                onClick={() => {
                  edit("");
                  notify("");
                }}
              >
                Clear
              </button>
            </div>
          </>
        )}
        {status && <p role="status">{status}</p>}
      </div>
    </details>
  );
}
