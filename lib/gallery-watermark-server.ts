import sharp from "sharp";
import { Readable } from "node:stream";
import { watermarkRect, type Watermark } from "./gallery-watermark";

const prefix = "data:image/png;base64,";
const logoOptions = { limitInputPixels: 1600 * 1600 };

export async function validateWatermark(input: unknown): Promise<Watermark> {
  const mark = input as Watermark;
  if (
    !mark ||
    typeof mark.enabled !== "boolean" ||
    typeof mark.logo !== "string" ||
    !mark.logo.startsWith(prefix) ||
    mark.logo.length > 1400000
  )
    throw Error("Invalid logo");
  const { enabled, logo, x, y, size, padding, opacity } = mark;
  if (
    ![x, y, size, padding, opacity].every((n) => Number.isFinite(n) && n >= 0 && n <= 100) ||
    size < 3 ||
    size > 60 ||
    padding > 20 ||
    opacity < 5
  )
    throw Error("Invalid position");
  const bytes = Buffer.from(logo.slice(prefix.length), "base64");
  const image = sharp(bytes, logoOptions);
  const { format, width, height, pages } = await image.metadata();
  if (format !== "png" || (pages ?? 1) > 1 || !width || !height || width > 1600 || height > 1600)
    throw Error("Invalid logo");
  const { data } = await image.toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (!data.some((n, i) => i % 4 === 3 && n > 0)) throw Error("Invisible logo");
  return { enabled, logo: prefix + bytes.toString("base64"), ratio: width / height, x, y, size, padding, opacity };
}

// Keep full resolution and never persist a composite or return the source URL.
export async function markedDownload(bytes: Uint8Array, mark: Watermark) {
  const image = sharp(bytes, { limitInputPixels: 150_000_000 });
  const meta = await image.metadata();
  const { width, height } = meta.autoOrient;
  const rect = watermarkRect(mark, width, height);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const logo = await sharp(Buffer.from(mark.logo.slice(prefix.length), "base64"), logoOptions)
    .resize(w, h, { fit: "fill" })
    .toColourspace("srgb")
    .ensureAlpha()
    .linear([1, 1, 1, mark.opacity / 100], [0, 0, 0, 0])
    .png()
    .toBuffer();
  const output = image
    .autoOrient()
    .composite([
      {
        input: logo,
        left: Math.min(width - w, Math.round(rect.x)),
        top: Math.min(height - h, Math.round(rect.y)),
      },
    ]);
  let type = "image/jpeg";
  switch (meta.format) {
    case "png":
      output.png();
      type = "image/png";
      break;
    case "webp":
      output.webp({ quality: 96 });
      type = "image/webp";
      break;
    case "tiff":
      output.tiff({ compression: "lzw" });
      type = "image/tiff";
      break;
    default:
      output.jpeg({ quality: 96, chromaSubsampling: "4:4:4" });
  }
  return new Response(Readable.toWeb(output) as ReadableStream<Uint8Array>, {
    headers: { "Content-Type": type, "Cache-Control": "private, no-store", "Content-Disposition": "attachment" },
  });
}
