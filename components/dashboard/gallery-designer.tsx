"use client";
import { useState } from "react";
import { Check, ExternalLink, RotateCcw } from "lucide-react";
import {
  templates,
  fonts,
  defaultDesign,
  palettes,
  preset,
  designStyle,
  covers,
  grids,
  cards,
  corners,
  type GalleryDesign,
  type Template,
} from "@/lib/gallery-design";
import type { GalleryEdit, GalleryOperation } from "@/lib/gallery-project";
import { galleryControl, galleryPrimary } from "./gallery-upload";
import { previewSource } from "./photo-preview";

type Props = {
  slug: string;
  petal: boolean;
  gallery: GalleryEdit;
  disabled: boolean;
  save: (op: GalleryOperation) => Promise<boolean>;
};
export default function GalleryDesigner({ gallery, petal, slug, disabled, save }: Props) {
  const [open, toggle] = useState(false);
  const [draft, edit] = useState<GalleryDesign | null>();
  const [saved, notify] = useState(false);
  const chosen = draft === undefined ? gallery.design : draft;
  const design = chosen ?? defaultDesign(petal);
  const dirty = JSON.stringify(chosen ?? null) !== JSON.stringify(gallery.design ?? null);
  const query = new URLSearchParams({
    project: slug,
    studio: petal ? "petalstories" : "roselanesbyjeev",
    design: JSON.stringify(chosen ?? null),
  });
  function change(next: GalleryDesign | null) {
    notify(false);
    edit(next);
  }
  function customize(patch: Partial<GalleryDesign>) {
    change({ ...design, ...patch });
  }
  const controls = [
    ["font", "Heading font", Object.keys(fonts)],
    ["cover", "Cover layout", covers],
    ["grid", "Photo grid", grids],
    ["cards", "Event crop", cards],
    ["corners", "Corners", corners],
  ] as const;
  return (
    <details open className="gallery-panel gallery-designer text-sm" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        Gallery design{" "}
        <span className="ml-2 text-xs font-normal text-neutral-400">
          {chosen ? design.template : "Studio default"} · {design.palette}
          {dirty ? " · Unsaved" : ""}
        </span>
      </summary>
      {open && (
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          <div className="template-options">
            {(Object.keys(templates) as Template[]).map((name) => {
              const active = design.template === name;
              const sample = active ? design : preset(name);
              const src = gallery.cover || gallery.albums[0]?.thumbnail;
              return (
                <button
                  type="button"
                  key={name}
                  aria-pressed={active}
                  onClick={() => change(preset(name))}
                  aria-label={name}
                >
                  <span
                    className="design-sample"
                    aria-hidden="true"
                    data-layout={sample.cover}
                    style={designStyle(sample)}
                  >
                    {src && (
                      <span
                        style={{
                          backgroundImage: 'url("' + previewSource(src) + '")',
                          backgroundPosition: gallery.coverFocus
                            ? gallery.coverFocus.x + "% " + gallery.coverFocus.y + "%"
                            : "50% 38%",
                        }}
                      />
                    )}
                    <b
                      style={{
                        fontFamily:
                          sample.font === "Fraunces"
                            ? "Editorial,serif"
                            : sample.font === "DM Sans"
                              ? "Studio,sans-serif"
                              : fonts[sample.font],
                      }}
                    >
                      {gallery.name}
                    </b>
                  </span>
                  <span className="flex items-center justify-between gap-1 px-2 py-2">
                    {name}
                    {active && <Check size={15} />}
                  </span>
                </button>
              );
            })}
          </div>
          <div>
            <p className="mb-2 font-medium">Colour theme · {design.palette}</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(palettes) as GalleryDesign["palette"][]).map((p) => {
                const [paper, , wine, accent, , , , wash] = palettes[p];
                return (
                  <button
                    key={p}
                    type="button"
                    className="design-swatch"
                    title={p}
                    aria-label={p}
                    aria-pressed={design.palette === p}
                    onClick={() => customize({ palette: p })}
                  >
                    {[wine, accent, wash, paper].map((color, i) => (
                      <span key={i} style={{ background: color }} />
                    ))}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="design-controls">
            {controls.map(([field, label, options]) => (
              <label key={field}>
                {label}
                <select
                  className={galleryControl}
                  value={design[field]}
                  onChange={(e) => customize({ [field]: e.target.value })}
                >
                  {options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Title size · {design.size}%
              <input
                type="range"
                min={70}
                max={130}
                step={5}
                value={design.size}
                onChange={(e) => customize({ size: +e.target.value })}
              />
            </label>
            <label>
              Photo spacing · {design.gap}px
              <input
                type="range"
                min={0}
                max={32}
                value={design.gap}
                onChange={(e) => customize({ gap: +e.target.value })}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={galleryPrimary}
              disabled={!dirty}
              onClick={async () => {
                if (await save({ action: "design", design: chosen ?? null })) {
                  edit(undefined);
                  notify(true);
                }
              }}
            >
              Save design
            </button>
            <a
              className={galleryControl + " inline-flex items-center gap-2"}
              href={"/dashboard/preview?" + query}
              target="_blank"
              rel="noreferrer"
            >
              Preview design <ExternalLink size={14} />
            </a>
            <button
              type="button"
              className="inline-flex items-center gap-2 px-2 py-2"
              onClick={() => change(null)}
            >
              <RotateCcw size={14} />
              Studio default
            </button>
            {dirty && (
              <button type="button" onClick={() => edit(undefined)}>
                Discard changes
              </button>
            )}
            {saved && !dirty && <span role="status">Design saved</span>}
          </div>
          <p className="text-xs text-neutral-400">
            Preview opens this gallery with your changes. Save to apply them only to this project. Grid crops leave
            full photos unchanged.
          </p>
        </fieldset>
      )}
    </details>
  );
}
