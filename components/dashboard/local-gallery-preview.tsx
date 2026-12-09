"use client";

import { ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";

export function LocalGalleryPreview({ file, className }: { file: File; className: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);

  return (
    <div className={`grid place-items-center overflow-hidden rounded-md bg-neutral-800 ${className}`}>
      {url && !failed ? (
        <img src={url} alt="" onError={() => setFailed(true)} className="size-full object-cover" />
      ) : <ImageIcon className="size-4 text-neutral-500" aria-hidden="true" />}
    </div>
  );
}
