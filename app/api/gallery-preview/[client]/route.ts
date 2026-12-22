import sharp from "sharp";
import { PIXORA_CONFIG } from "@/components/pixora/lib/config";
import { galleryPreview } from "@/lib/gallery-preview";
import { isPetalHost } from "@/lib/studios";

// WhatsApp needs a small public image even when the gallery uses WebP.
export async function GET(req: Request, context: { params: Promise<{ client: string }> }) {
  const petal = isPetalHost(req.headers.get("host"));
  const album = new URL(req.url).searchParams.get("album") ?? undefined;
  const missing = () => new Response(null, { status: 404 });
  try {
    const preview = await galleryPreview(petal, { ...await context.params, album });
    if (!preview) return missing();
    const cdn = new URL(PIXORA_CONFIG.R2_BASE_URL);
    const source = new URL(preview.cover, cdn);
    if (source.origin !== cdn.origin || source.username || source.password) return missing();
    const res = await fetch(source, { redirect: "error", signal: AbortSignal.timeout(5000) });
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) return missing();
    const jpeg = await sharp(await res.arrayBuffer(), { limitInputPixels: 80000000 })
      .rotate().resize(1200, 630, { position: sharp.strategy.attention })
      .jpeg({ quality: 78, mozjpeg: true }).toBuffer();
    return new Response(new Uint8Array(jpeg), { headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=300, s-maxage=3600",
    } });
  } catch {
    return missing();
  }
}
