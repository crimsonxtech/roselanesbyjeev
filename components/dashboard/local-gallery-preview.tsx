"use client";
import { PhotoPreview } from "./photo-preview";

import { ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";

export function LocalGalleryPreview({ file, className }: { file: File; className: string }) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);

  return (
    <div className={`grid place-items-center overflow-hidden rounded-md bg-neutral-800 ${className}`}>
      {url ? (
        <PhotoPreview loading="lazy" src={url} alt="" className="size-full object-cover" />
      ) : <ImageIcon className="size-4 text-neutral-500" aria-hidden="true" />}
    </div>
  );
}
