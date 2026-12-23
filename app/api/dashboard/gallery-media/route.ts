import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { galleryAdminStatus } from "@/lib/require-session";
import { galleryBucket, galleryStorage } from "@/lib/gallery-project-r2";
import { PIXORA_CONFIG } from "@/components/pixora/lib/config";

export async function GET(req: Request) {
  const status = await galleryAdminStatus();
  if (status) return new Response(null, { status });
  const key = new URL(req.url).searchParams.get("key") || "";
  if (
    ![PIXORA_CONFIG.PREFIX, "petalstories"].includes(key.split("/")[0]) ||
    key.split("/").includes("..") ||
    !/\.(webp|jpe?g|png|avif|tiff?)$/i.test(key)
  )
    return new Response(null, { status: 404 });
  const location = await getSignedUrl(
    galleryStorage(),
    new GetObjectCommand({ Bucket: galleryBucket, Key: key }),
    { expiresIn: 60 },
  );
  return new Response(null, { status: 307, headers: { "Cache-Control": "private,no-store", location } });
}
