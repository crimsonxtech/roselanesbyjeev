"use client";

/* eslint-disable @next/next/no-img-element */
import { useMemo, useState } from "react";
import { ImagePlus, Stamp } from "lucide-react";
import { LogoLayer } from "@/components/pixora/LogoLayer";
import type { Watermark } from "@/lib/gallery-watermark";
import type { GalleryEdit, GalleryOperation } from "@/lib/gallery-project";
import { previewSource } from "./photo-preview";
import { galleryControl, galleryPrimary } from "./gallery-upload";

const defaults: Watermark = {
  enabled: false,
  logo: "",
  ratio: 1,
  x: 100,
  y: 100,
  size: 18,
  padding: 3,
  opacity: 75,
};
const sliders = [
  ["size", "Logo width", 3, 60],
  ["opacity", "Opacity", 5, 100],
  ["padding", "Edge padding", 0, 20],
  ["x", "Horizontal", 0, 100],
  ["y", "Vertical", 0, 100],
] as const;

// SVG is decoded only in image mode. Persist a bounded transparent PNG, never active markup.
async function readLogo(file: File) {
  if (!["image/png", "image/svg+xml"].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw Error("Choose a PNG or SVG up to 5 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    const scale = Math.min(
      1400 / Math.max(img.naturalWidth, img.naturalHeight),
      file.type === "image/png" ? 1 : Infinity,
    );
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const logo = canvas.toDataURL("image/png");
    if (logo.length > 1400000) throw Error("Use a simpler logo or a smaller transparent PNG.");
    return { logo, ratio: canvas.width / canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function GalleryWatermark({
  gallery,
  disabled,
  save,
}: {
  gallery: GalleryEdit;
  disabled: boolean;
  save: (operation: GalleryOperation) => Promise<boolean>;
}) {
  const [draft, edit] = useState<Watermark>();
  const [message, notify] = useState("");
  const [loading, wait] = useState(false);
  const [open, setOpen] = useState(false);
  const saved = gallery.watermark ?? defaults;
  const mark = draft ?? saved;
  const busy = loading || disabled;
  const change = (values: Partial<Watermark>) => {
    notify("");
    edit({ ...mark, ...values });
  };
  const examples = useMemo(() => {
    const photos = [...gallery.highlights, ...gallery.albums.flatMap((a) => a.sections.flatMap((s) => s.photos))];
    const fallback = gallery.cover || photos[0]?.display;
    return [false, true].map((portrait) => {
      const p = photos.find((p) => p.width && p.height && (p.width < p.height) === portrait);
      return {
        portrait,
        src: p?.display || p?.thumb || fallback,
        width: p?.width || (portrait ? 2 : 3),
        height: p?.height || (portrait ? 3 : 2),
      };
    });
  }, [gallery]);
  return (
    <details open className="gallery-panel watermark-panel" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        Watermark · {mark.enabled ? "On" : "Off"}
        {draft ? " · Unsaved" : ""}
      </summary>
      {open && (
        <>
          <div className="wm-heading">
            <label>
              <input
                type="checkbox"
                role="switch"
                checked={mark.enabled}
                disabled={busy}
                onChange={(e) => change({ enabled: e.target.checked })}
              />{" "}
              Show on photos and downloads
            </label>
            <label className={galleryControl}>
              <ImagePlus size={17} />
              {mark.logo ? "Replace logo" : "Upload logo"}
              <input
                className="sr-only"
                type="file"
                accept="image/png,image/svg+xml"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  wait(true);
                  try {
                    change({ ...(await readLogo(file)), enabled: true });
                  } catch (error) {
                    notify(
                      error instanceof Error && error.name === "Error"
                        ? error.message
                        : "Could not read the logo. Try another PNG or SVG.",
                    );
                  } finally {
                    wait(false);
                  }
                }}
              />
            </label>
          </div>
          <p className="text-sm">
            Use a transparent PNG or SVG up to 5 MB. Downloads get a permanent watermark when enabled. Originals
            stay unchanged.
          </p>
          {mark.logo && (
            <div className="wm-layout">
              <div className="wm-examples">
                {examples.map(({ portrait, src, width, height }) => (
                  <figure key={String(portrait)}>
                    <div style={{ aspectRatio: width / height }}>
                      {src && <img alt="" src={previewSource(src)} />}
                      {mark.enabled && <LogoLayer mark={mark} width={width} height={height} preview />}
                    </div>
                    <figcaption>{portrait ? "Portrait" : "Landscape"}</figcaption>
                  </figure>
                ))}
              </div>
              <fieldset disabled={busy || !mark.enabled}>
                <legend>Logo position</legend>
                <div className="wm-presets">
                  {[
                    "Top left",
                    "Top centre",
                    "Top right",
                    "Middle left",
                    "Centre",
                    "Middle right",
                    "Bottom left",
                    "Bottom centre",
                    "Bottom right",
                  ].map((name, i) => {
                    const x = (i % 3) * 50,
                      y = Math.floor(i / 3) * 50;
                    return (
                      <button
                        type="button"
                        key={name}
                        title={name}
                        aria-label={name}
                        aria-pressed={mark.x === x && mark.y === y}
                        onClick={() => change({ x, y })}
                      >
                        {mark.x === x && mark.y === y ? <Stamp size={17} /> : <span className="wm-dot" />}
                      </button>
                    );
                  })}
                </div>
                {sliders.map(([key, label, min, max]) => (
                  <label key={key}>
                    {label} <output>{mark[key]}%</output>
                    <input
                      type="range"
                      aria-label={label}
                      min={min}
                      max={max}
                      value={mark[key]}
                      onChange={(e) => change({ [key]: e.target.valueAsNumber })}
                    />
                  </label>
                ))}
              </fieldset>
            </div>
          )}
          {message && <p role="status">{message}</p>}
          <div className="wm-footer">
            <button
              type="button"
              className={galleryControl}
              disabled={!draft || busy}
              onClick={() => {
                edit(undefined);
                notify("");
              }}
            >
              Discard
            </button>
            <button
              type="button"
              className={galleryPrimary}
              disabled={busy || !draft || !mark.logo}
              onClick={async () => {
                if (await save({ action: "watermark", watermark: mark })) {
                  edit(undefined);
                  notify("Watermark saved.");
                } else notify("Could not save. Check the gallery error below.");
              }}
            >
              {loading ? "Preparing logo…" : "Save watermark"}
            </button>
          </div>
        </>
      )}
    </details>
  );
}
