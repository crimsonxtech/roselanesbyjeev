import sharp from "sharp";

/**
 * Photography-grade WebP settings.
 *
 * thumb   640px wide  q76  -> grid is ~300 css px wide on desktop (2x = 600px)
 *                             and ~190 css px on phones (3x = 570px)
 * display 2400px long q82  -> covers a 2x laptop (3024x1964) lightbox fit
 *
 * smartSubsample keeps chroma detail on edges (red fabric, jewellery, lashes)
 * that plain 4:2:0 subsampling smears. effort 6 squeezes ~5-8% more out of the
 * same quality. Embedded colour profiles (P3 / AdobeRGB) are converted to sRGB
 * so colours match in every browser.
 */
export const GALLERY_IMAGE = {
  thumb: { width: 640, quality: 76, effort: 5 },
  display: { longEdge: 2400, quality: 82, effort: 6 },
} as const;

export function encodeThumbnail(bytes: Uint8Array, limitInputPixels: number) {
  return sharp(bytes, { failOn: "error", limitInputPixels }).rotate()
    .resize({ width: GALLERY_IMAGE.thumb.width, withoutEnlargement: true })
    .sharpen({ sigma: 0.5 })
    .webp({
      quality: GALLERY_IMAGE.thumb.quality,
      effort: GALLERY_IMAGE.thumb.effort,
      smartSubsample: true,
    })
    .toBuffer();
}

export function encodeDisplay(bytes: Uint8Array, limitInputPixels: number) {
  return sharp(bytes, { failOn: "error", limitInputPixels }).rotate()
    .resize({
      width: GALLERY_IMAGE.display.longEdge,
      height: GALLERY_IMAGE.display.longEdge,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({
      quality: GALLERY_IMAGE.display.quality,
      effort: GALLERY_IMAGE.display.effort,
      smartSubsample: true,
    })
    .toBuffer({ resolveWithObject: true });
}

export async function encodeWebpVariants(bytes: Uint8Array, limitInputPixels = 400_000_000) {
  const [thumbOut, displayOut] = await Promise.all([
    encodeThumbnail(bytes, limitInputPixels),
    encodeDisplay(bytes, limitInputPixels),
  ]);

  return {
    thumb: thumbOut,
    display: displayOut.data,
    width: displayOut.info.width,
    height: displayOut.info.height,
  };
}
