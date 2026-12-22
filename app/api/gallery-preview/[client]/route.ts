import sharp from "sharp";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { localKey } from "@/lib/gallery-admin-r2";
import { withStudio } from "@/lib/studio-server";
import { galleryStorage, galleryBucket } from "@/lib/gallery-project-r2";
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
    const Key=withStudio(petal,()=>localKey(preview.client,preview.cover));
    if(!Key) return missing();
    const res=await galleryStorage().send(new GetObjectCommand({Bucket:galleryBucket,Key}));
    if(!res.Body) return missing();
    const jpeg = await sharp(await res.Body.transformToByteArray(), { limitInputPixels: 80000000 })
      .rotate().resize(1200, 630, { position: sharp.strategy.attention })
      .jpeg({ quality: 78, mozjpeg: true }).toBuffer();
    return new Response(new Uint8Array(jpeg), { headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
    } });
  } catch {
    return missing();
  }
}
