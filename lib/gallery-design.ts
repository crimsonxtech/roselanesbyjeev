import type { CSSProperties } from "react";

// paper, ink, primary, accent, muted text, navigation, navigation text, tint
export const palettes = {
  Rosewood: ["#faf7f1", "#341d23", "#63172e", "#8f5836", "#755f5a", "#36101e", "#f4ddba", "#efe6da"],
  "Petal blush": ["#fff7f0", "#48252e", "#a62c50", "#ab3954", "#80585a", "#fbe5da", "#76243c", "#f9dfd9"],
  "Sea glass": ["#f1faf8", "#123c38", "#156059", "#25645b", "#436864", "#0d3734", "#e0fff4", "#d7ebe6"],
  Midnight: ["#111621", "#fafafa", "#344d78", "#efc98e", "#b7c2d7", "#090e19", "#ebd7b9", "#222c40"],
  "Olive grove": ["#f6f6ed", "#263326", "#404f2a", "#6e532d", "#57624c", "#303922", "#fff7d9", "#e2e7d4"],
  Porcelain: ["#ffffff", "#202020", "#262626", "#4e5056", "#565759", "#161616", "#fff", "#eeeeef"],
  "Lilac mist": ["#faf6ff", "#352640", "#633877", "#78448a", "#685372", "#eee5f7", "#47204e", "#eee3f4"],
  Sandstone: ["#fcf4e6", "#483123", "#884322", "#834721", "#76503c", "#512c1f", "#fff1d7", "#f3dfc6"],
  "French blue": ["#f5f8fe", "#23364c", "#244f72", "#365987", "#4d6380", "#142c45", "#f6f8ff", "#dde8f5"],
  Onyx: ["#151514", "#faf8f2", "#484642", "#dbc797", "#c1bbaa", "#080808", "#fff9eb", "#292827"],
  Bordeaux: ["#231219", "#fff1e3", "#77334b", "#ffc8a8", "#d8b9c3", "#190b11", "#ffe7da", "#41212d"],
  Marigold: ["#fffaf0", "#45280e", "#854416", "#915110", "#715135", "#ffebbd", "#50290e", "#f9e5b6"],
} as const;
export const fonts = {
  Fraunces: "Folio, Georgia, serif",
  "Cormorant Garamond": '"Cormorant Garamond", Georgia, serif',
  "Bodoni Moda": '"Bodoni Moda", Georgia, serif',
  Lora: "Lora, Georgia, serif",
  "Dancing Script": "GalleryScript, cursive",
  Luvee: "GalleryLuvee, Georgia, serif",
  "DM Sans": "GallerySans, sans-serif",
  "Josefin Sans": '"Josefin Sans", sans-serif',
  "Space Grotesk": '"Space Grotesk", sans-serif',
  "IBM Plex Mono": '"IBM Plex Mono", monospace',
};
export const covers = ["Classic", "Centred", "Split", "Frame", "Cinema", "Journal"] as const;
export const grids = ["Justified", "Square", "Portrait", "Landscape", "Story"] as const;
export const cards = ["Classic", "Portrait", "Square", "Wide"] as const;
export const corners = ["Classic", "Sharp", "Soft", "Round"] as const;
type Settings = {
  palette: keyof typeof palettes;
  font: keyof typeof fonts;
  cover: (typeof covers)[number];
  grid: (typeof grids)[number];
  cards: (typeof cards)[number];
  corners: (typeof corners)[number];
  gap: number;
  size: number;
};
export const templates = {
  "Roselane's": {
    palette: "Rosewood",
    font: "Fraunces",
    cover: "Classic",
    grid: "Justified",
    cards: "Classic",
    corners: "Classic",
    gap: 6,
    size: 100,
  },
  "Petal's": {
    palette: "Petal blush",
    font: "Dancing Script",
    cover: "Centred",
    grid: "Justified",
    cards: "Square",
    corners: "Round",
    gap: 10,
    size: 110,
  },
  Atelier: {
    palette: "Porcelain",
    font: "Bodoni Moda",
    cover: "Split",
    grid: "Portrait",
    cards: "Portrait",
    corners: "Sharp",
    gap: 14,
    size: 90,
  },
  Nocturne: {
    palette: "Midnight",
    font: "Space Grotesk",
    cover: "Cinema",
    grid: "Landscape",
    cards: "Wide",
    corners: "Sharp",
    gap: 3,
    size: 90,
  },
  Meadow: {
    palette: "Olive grove",
    font: "Cormorant Garamond",
    cover: "Frame",
    grid: "Square",
    cards: "Square",
    corners: "Soft",
    gap: 16,
    size: 110,
  },
  "Field Notes": {
    palette: "Sandstone",
    font: "Josefin Sans",
    cover: "Journal",
    grid: "Story",
    cards: "Wide",
    corners: "Soft",
    gap: 22,
    size: 80,
  },
} satisfies Record<string, Settings>;
export type Template = keyof typeof templates;
export type GalleryDesign = Settings & { template: Template };
export function preset(template: Template): GalleryDesign {
  return { template, ...templates[template] };
}
export function defaultDesign(petal: boolean): GalleryDesign {
  return { ...preset("Roselane's"), palette: petal ? "Petal blush" : "Rosewood" };
}
export function readDesign(input: unknown): GalleryDesign | undefined {
  if (!input || typeof input !== "object") return;
  const { template, palette, font, cover, grid, cards, corners, gap, size } = input as GalleryDesign;
  if (
    typeof template !== "string" ||
    !Object.hasOwn(templates, template) ||
    typeof palette !== "string" ||
    !Object.hasOwn(palettes, palette) ||
    typeof font !== "string" ||
    !Object.hasOwn(fonts, font) ||
    !covers.includes(cover) ||
    !grids.includes(grid) ||
    !cards.includes(cards) ||
    !corners.includes(corners) ||
    !Number.isInteger(gap) ||
    gap < 0 ||
    gap > 32 ||
    !Number.isInteger(size) ||
    size < 70 ||
    size > 130
  )
    return;
  return { template, palette, font, cover, grid, cards, corners, gap, size };
}
export function designStyle(d: GalleryDesign): CSSProperties {
  const [paper, ink, wine, accent, muted, nav, text, wash] = palettes[d.palette];
  return {
    "--paper": paper,
    "--ink": ink,
    "--wine": wine,
    "--accent": accent,
    "--muted": muted,
    "--nav": nav,
    "--nav-text": text,
    "--wash": wash,
    "--line": ink + "26",
    "--serif": fonts[d.font],
    "--title-scale": d.size / 100,
    "--gap": d.gap + "px",
    "--card-ratio": { Classic: undefined, Square: "1", Portrait: "4/5", Wide: "16/9" }[d.cards],
    "--round": { Sharp: "0px", Soft: "9px", Round: "22px", Classic: undefined }[d.corners],
  } as CSSProperties;
}
