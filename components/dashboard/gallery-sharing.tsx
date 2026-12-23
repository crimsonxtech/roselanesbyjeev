"use client";
import { useState } from "react";
import { Copy, Share2, Pencil, Images, FolderOpen } from "lucide-react";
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
  const [editing, setEditing] = useState(false);
  const [naming, setNaming] = useState(false);
  const style = (active: boolean) =>
    (active ? galleryPrimary : galleryControl) + " inline-flex items-center gap-2";
  return (
    <div className="mt-4 space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="break-all">Client link /{current}</span>
        <button
          type="button"
          className={style(false)}
          disabled={busy}
          aria-expanded={editing}
          onClick={() => {
            setLink(current);
            setEditing(!editing);
          }}
        >
          <Pencil size={16} />
          {editing ? "Cancel" : "Edit link"}
        </button>
      </div>
      {editing && (
        <form
          className="flex flex-wrap gap-2 items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save({ action: "link", link: next })) setEditing(false);
          }}
        >
          <label className="grid gap-1 min-w-0">
            Custom link
            <input
              autoFocus
              onFocus={(e) => e.target.select()}
              className={galleryInput + " min-w-0"}
              maxLength={90}
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
          </label>
          <button disabled={busy || !next || next === current || next === slug} className={galleryPrimary}>
            Save link
          </button>
          <p className="w-full break-all text-xs">
            {link !== current &&
              (next && next !== current && next !== slug
                ? "New link /" + next + ". "
                : "Choose a different link. ")}
            Previous links will still work.
          </p>
        </form>
      )}
      <div
        className="flex flex-wrap items-center gap-2 border-t border-current/15 pt-3"
        role="group"
        aria-label="Client gallery layout"
      >
        <span className="mr-2 font-medium">Client view</span>
        <button
          type="button"
          className={style(direct)}
          aria-pressed={direct}
          disabled={busy}
          onClick={() => {
            setNaming(false);
            if (!direct) void save({ action: "layout", layout: "direct" });
          }}
        >
          <Images size={17} /> Direct photos
        </button>
        <button
          type="button"
          className={style(!direct)}
          aria-pressed={!direct}
          disabled={busy}
          onClick={() => {
            if (!direct) return;
            if (single) {
              setName(gallery.albums[0]?.name || "");
              setNaming(true);
            } else void save({ action: "layout", layout: "albums" });
          }}
        >
          <FolderOpen size={17} /> Events
        </button>
      </div>
      {naming && direct && single ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save({ action: "layout", layout: "albums", name: name.trim() })) setNaming(false);
          }}
        >
          <label className="grid gap-1 min-w-0">
            Event name
            <input
              autoFocus
              onFocus={(e) => e.target.select()}
              className={galleryInput + " min-w-0"}
              required
              maxLength={90}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className={galleryPrimary} disabled={busy || !name.trim()}>
            Save event
          </button>
          <button type="button" className={galleryControl} disabled={busy} onClick={() => setNaming(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <p className="text-xs leading-relaxed" role="status">
          {direct
            ? "Clients see one photo grid. Choose Events to " +
              (single ? "show a named event." : "restore your event list.")
            : "Clients see event covers first. Choose Direct photos to show one grid and keep your events and tabs."}
        </p>
      )}
    </div>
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
    <details open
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
