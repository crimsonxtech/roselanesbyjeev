import { headers } from "next/headers";
import { auth } from "@/lib/auth";

export async function requireSession() {
  return auth.api.getSession({ headers: await headers() });
}

export function isGalleryAdmin(email: string) {
  const admins = (process.env.GALLERY_ADMIN_EMAILS ?? "").split(",").map((value) => value.trim().toLowerCase());
  return !!email && admins.includes(email.toLowerCase());
}

export async function galleryAdminStatus() {
  const session = await requireSession();
  if (!session) return 401;
  return isGalleryAdmin(session.user.email) ? null : 403;
}
