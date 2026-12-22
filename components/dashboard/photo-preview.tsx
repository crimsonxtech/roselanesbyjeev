"use client";

import {PIXORA_CONFIG} from "@/components/pixora/lib/config";
export function previewSource(src:string){
 const base=PIXORA_CONFIG.R2_BASE_URL.replace(/\/$/,"")+"/";
 return src?.startsWith(base)?"/api/dashboard/gallery-media?key="+encodeURIComponent(decodeURIComponent(src.slice(base.length))):src;
}

import { ImageOff } from "lucide-react";
import { useState } from "react";

type Props = { src: string; alt: string; className: string; loading?: "lazy" | "eager"; draggable?: boolean };
export function PhotoPreview(props: Props) {
  return <Preview key={props.src} {...props} />;
}
function Preview({ className, src, alt, ...rest }: Props) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  return (
    <span className={`photo-preview ${className}`} data-state={state}>
      {state === "error" || !src ? (
        <span role="img" aria-label={`Preview unavailable. ${alt}`} title="Preview unavailable">
          <ImageOff size={18} />
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...rest}
          alt={alt}
          src={previewSource(src)}
          decoding="async"
          onLoad={() => setState("ready")}
          onError={() => setState("error")}
          ref={(el) => {
            if (el?.complete) setState(el.naturalWidth ? "ready" : "error");
          }}
        />
      )}
    </span>
  );
}

export function UploadProgress({ value }: { value: number }) {
  return (
    <span role="status" className="block text-xs text-neutral-400">
      {value === 100 ? "Preparing preview…" : `Uploading ${value}%`}
      <progress aria-label="Photo upload" value={value === 100 ? undefined : value} max={100} />
    </span>
  );
}
