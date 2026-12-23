import type { Watermark } from "@/lib/gallery-watermark";
export interface Photo {
    id?: string;
    name?: string;
    thumb: string;
    display: string;
    original?: string;
    originalFilename?: string;
    width?: number;
    height?: number;
    capturedAt?: string | null;
    date?: string;
    modified?:number;
    addedAt?:string;
    favorite?: boolean;
}

import type { GallerySort } from "@/lib/gallery-library";

export interface Section {
    sortBy?: GallerySort;
    name: string;
    photos: Photo[];
}

export type CoverFocus = { x: number; y: number };

export interface Album {
    sortBy?: GallerySort;
    coverFocus?: CoverFocus;
    allOrder?:string[];
    id: string;
    name: string;
    thumbnail?: string;
    coverImage?: string;
    photoCount?: number;
    sections: Section[];
}

export interface Gallery {
    design?: import('@/lib/gallery-design').GalleryDesign;
    sortBy?: GallerySort;
    highlightsSort?: GallerySort;
    layout?: "direct" | "albums";
    links?: string[];

    watermark?: Watermark;
    coverFocus?: CoverFocus;
    allOrder?:string[];
    createdAt?:string;
    projectName: string;
    coupleNames?: string;
    coverImage: string;
    albums?: Album[];
    highlights?: Photo[];
    pin?: string | number | null;
    passwordProtected?: boolean;
}

export interface Selections {
  isClient:boolean;
  publicAccess?:boolean;
  email?:string;
  favorites:string[];
  hidden:string[];
  albums:{id:string;name:string;email:string;photos:string[]}[];
}
