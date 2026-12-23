import { handleCallback } from "@vercel/queue";
import { withStudio } from "@/lib/studio-server";
import { expireRecovery } from "@/lib/gallery-recovery";

export const maxDuration = 60;
export const POST = handleCallback(async ({ id, petal }: { id: string; petal: boolean }) => {
  if (typeof petal !== "boolean") throw Error("Invalid studio");
  await withStudio(petal, () => expireRecovery(id));
});
