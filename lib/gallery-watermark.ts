export type Watermark = {
  enabled: boolean;
  logo: string;
  ratio: number;
  x: number;
  y: number;
  size: number;
  padding: number;
  opacity: number;
};

// Position is measured within the available space after the inset and logo size.
// Width is relative to the photo, padding to its shorter edge.
export function watermarkRect(mark: Watermark, width: number, height: number) {
  const inset = (Math.min(width, height) * mark.padding) / 100;
  const w = Math.min((width * mark.size) / 100, (height - 2 * inset) * mark.ratio);
  const h = w / mark.ratio;
  return {
    x: inset + ((width - 2 * inset - w) * mark.x) / 100,
    y: inset + ((height - 2 * inset - h) * mark.y) / 100,
    width: w,
    height: h,
  };
}
