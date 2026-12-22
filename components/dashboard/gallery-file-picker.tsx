"use client";

import { useRef, type ChangeEventHandler } from "react";
import { Images } from "lucide-react";
import { galleryControl } from "./gallery-upload";

export function GalleryFilePicker({ label, disabled, onChange }: {
  label: string;
  disabled?: boolean;
  onChange: ChangeEventHandler<HTMLInputElement>;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} hidden type="file" multiple accept="image/jpeg,image/png,image/webp,image/tiff,.tif,.tiff"
        disabled={disabled} onChange={onChange} />
      <button type="button" disabled={disabled} className={galleryControl + " inline-flex min-h-11 items-center gap-2 font-medium"}
        onClick={() => input.current?.click()}>
        <Images className="size-4" aria-hidden="true" />{label}
      </button>
    </>
  );
}
