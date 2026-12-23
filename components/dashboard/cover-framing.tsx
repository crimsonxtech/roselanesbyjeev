"use client";

import { useRef, useState } from "react";
import { Monitor, Tablet, Smartphone, RotateCcw, Move } from "lucide-react";
import type { CoverFocus } from "@/components/pixora/lib/types";
import { galleryControl, galleryPrimary } from "./gallery-upload";
import { previewSource } from "./photo-preview";

// Match the client cover heights and album card ratios at representative viewport sizes.
const devices = [
  { name: "Desktop", icon: Monitor, width: 1440, height: 900 },
  { name: "Tablet", icon: Tablet, width: 768, height: 1024 },
  { name: "Phone", icon: Smartphone, width: 390, height: 844 },
];

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10));

export default function CoverFraming({
  design,
  src,
  album,
  initial,
  busy,
  save,
  cancel,
}: {
  design?: import("@/lib/gallery-design").GalleryDesign;
  src: string;
  album: boolean;
  initial?: CoverFocus;
  busy: boolean;
  save: (focus?: CoverFocus) => void;
  cancel: () => void;
}) {
  const [device, setDevice] = useState(devices[0]);
  const [card, setCard] = useState(album);
  const [focus, setFocus] = useState(initial);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const drag = useRef<{ left: number; top: number; dx: number; dy: number; start: CoverFocus } | null>(null);
  const point = focus ?? { x: 50, y: card ? 50 : 38 };
  const phone = device.width < 760;
  const fraction = album ? (phone ? 0.46 : 0.48) : phone ? 0.7 : 0.72;
  const {width,height}=device;
  const coverHeight = height * fraction;
  const layout = design?.cover ?? "Classic";
  const banner = {
    Classic:width/coverHeight,
    Centred:width/coverHeight,
    Split:phone?width/(height*0.44):width/2/coverHeight,
    Cinema:width/(coverHeight-2*Math.max(14,width*0.03)),
    Frame:(width-2*Math.max(10,width*0.02))/coverHeight,
    Journal:(width-2*Math.max(18,width*0.046))/(height*0.5),
  }[layout];
  const cardRatio = {Classic:phone?1.48:1.32,Portrait:0.8,Square:1,Wide:16/9}[design?.cards??"Classic"];
  const ratio = card ? cardRatio : banner;

  return (
    <div className="cover-framing">
      <div className="frame-options">
        {devices.map((d) => (
          <button key={d.name} type="button" aria-pressed={device === d} onClick={() => setDevice(d)}>
            <d.icon size={17} />
            {d.name}
          </button>
        ))}
      </div>
      {album && (
        <div className="frame-options">
          <button type="button" aria-pressed={card} onClick={() => setCard(true)}>
            Event card
          </button>
          <button type="button" aria-pressed={!card} onClick={() => setCard(false)}>
            Event banner
          </button>
        </div>
      )}
      <div className="frame-stage">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={previewSource(src)}
          alt="Cover crop preview"
          draggable={false}
          style={{
            aspectRatio: ratio,
            width: `min(100%, ${ratio * 42}dvh)`,
            objectPosition: `${point.x}% ${point.y}%`,
          }}
          onLoad={() => setReady(true)}
          onError={() => setError(true)}
          onPointerDown={(event) => {
            if (!ready || !event.isPrimary || event.button !== 0) return;
            const img = event.currentTarget;
            const rect = img.getBoundingClientRect();
            const scale = Math.max(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
            drag.current = {
              left: event.clientX,
              top: event.clientY,
              dx: img.naturalWidth * scale - rect.width,
              dy: img.naturalHeight * scale - rect.height,
              start: point,
            };
            img.setPointerCapture(event.pointerId);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onPointerMove={(event) => {
            const d = drag.current;
            if (!d || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            setFocus({
              x: d.dx > 0.5 ? clamp(d.start.x - ((event.clientX - d.left) * 100) / d.dx) : d.start.x,
              y: d.dy > 0.5 ? clamp(d.start.y - ((event.clientY - d.top) * 100) / d.dy) : d.start.y,
            });
          }}
        />
      </div>
      {error ? (
        <p role="alert">Could not load this cover. Close and try again.</p>
      ) : (
        <p>
          <Move size={16} /> Drag the photo to adjust the crop. One position applies across all previews.
        </p>
      )}
      <div className="frame-sliders">
        {(["x", "y"] as const).map((axis) => (
          <label key={axis}>
            {axis === "x" ? "Horizontal" : "Vertical"} · {Math.round(point[axis])}%
            <input
              type="range"
              min={0}
              max={100}
              step={0.1}
              value={point[axis]}
              onChange={(e) => setFocus({ ...point, [axis]: e.target.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      <div className="frame-footer">
        <button type="button" className={galleryControl} onClick={() => setFocus(undefined)}>
          <RotateCcw size={15} /> Reset
        </button>
        <button type="button" className={galleryControl} onClick={cancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className={galleryPrimary} onClick={() => save(focus)} disabled={busy || !ready}>
          {busy ? "Saving…" : "Save cover"}
        </button>
      </div>
    </div>
  );
}
