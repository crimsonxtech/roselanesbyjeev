"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { LogoLayer } from "./LogoLayer";
import type { Watermark } from "@/lib/gallery-watermark";
import { useGallery } from "./GalleryProvider";

export default function GalleryMark({
    width,
    height,
    contain = false,
}: {
    width?: number;
    height?: number;
    contain?: boolean;
}) {
    const {
        gallery: { watermark },
    } = useGallery();
    if (!watermark?.enabled) return null;
    if (width && height) return <LogoLayer mark={watermark} width={width} height={height} contain={contain} />;
    return <MeasuredMark mark={watermark} contain={contain} />;
}

// Cover crops use the visible frame. Legacy slides without dimensions use the decoded photo.
function MeasuredMark({ mark, contain }: { mark: Watermark; contain: boolean }) {
    const ref = useRef<HTMLElement>(null);
    const [size, setSize] = useState<number[]>([]);
    useLayoutEffect(() => {
        const parent = ref.current!.parentElement!;
        const image = parent.querySelector<HTMLImageElement>("img.lb-image, img.ss-image");
        const measure = () => {
            if (contain && image?.naturalWidth) setSize([image.naturalWidth, image.naturalHeight]);
            else setSize([parent.clientWidth, parent.clientHeight]);
        };
        const observer = new ResizeObserver(measure);
        observer.observe(parent);
        image?.addEventListener("load", measure);
        measure();
        return () => {
            observer.disconnect();
            image?.removeEventListener("load", measure);
        };
    }, [contain]);
    return (
        <>
            <i hidden ref={ref} />
            {!!size[0] && !!size[1] && <LogoLayer mark={mark} width={size[0]} height={size[1]} contain={contain} />}
        </>
    );
}
