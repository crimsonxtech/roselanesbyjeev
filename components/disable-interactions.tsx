"use client";

import { useEffect } from "react";

/** Keep the photo context-menu guard without blocking browser zoom or text actions. */
export function DisableInteractions() {
  useEffect(() => {
    const protectPhoto = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("img,video")) event.preventDefault();
    };
    document.addEventListener("contextmenu", protectPhoto);
    return () => document.removeEventListener("contextmenu", protectPhoto);
  }, []);
  return null;
}
