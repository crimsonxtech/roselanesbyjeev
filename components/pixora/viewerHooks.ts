"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

// Locks page scroll while an overlay (lightbox / slideshow) is open.
export function useBodyScrollLock() {
    useLayoutEffect(() => {
        const html = document.documentElement;
        html.classList.add("gallery-viewing");
        const siblings = document.querySelectorAll<HTMLElement>(
            ".pixora-root > :is(nav, header, .gallery-container, .scroll-top-btn, .preview-switch)"
        );
        siblings.forEach(el => { el.inert = true; });
        return () => {
            html.classList.remove("gallery-viewing");
            siblings.forEach(el => { el.inert = false; });
        };
    }, []);
}

// Briefly adds a `flash` class to a button (restartable) for tap feedback.
export function useFlash() {
    const [flashing, setFlashing] = useState<string | null>(null);
    const timer = useRef<number | undefined>(undefined);

    useEffect(() => () => window.clearTimeout(timer.current), []);

    const flash = useCallback((name: string) => {
        window.clearTimeout(timer.current);
        setFlashing(null);
        requestAnimationFrame(() => {
            setFlashing(name);
            timer.current = window.setTimeout(() => setFlashing(null), 180);
        });
    }, []);

    return { flashing, flash };
}
