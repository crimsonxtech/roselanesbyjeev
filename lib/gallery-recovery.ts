import { randomUUID } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { isPetal, withStudio } from "./studio-server";
import { GalleryProjectError } from "./gallery-project-r2";
import type { RecoveryEntry } from "./gallery-project";
import type { Prisma } from "@/generated/prisma/client";

type DB = Pick<Prisma.TransactionClient, "$executeRaw">;
const prefix = () => "recovery:" + (isPetal() ? "petal:" : "rose:");
const key = (id: string) => prefix() + id;
const interval = 300_000;
export type Personal = {
  project: string;
  index: number;
  album: { id: string; email: string; name: string; photos: string[] };
};
type RecordState = RecoveryEntry & { payload: string };

export const recoveryStore = {
  async stage(
    details: Pick<RecoveryEntry, "slug" | "title" | "label" | "kind">,
    payload: unknown,
    { db, project }: { db?: DB; project?: string },
  ) {
    const client = db ?? (await import("./prisma")).prisma;
    const packed = gzipSync(JSON.stringify(payload), { level: 2 }).toString("base64");
    const petal = isPetal();
    // Media reads already fetch permissions. Temporarily revalidate cached
    // manifests while this mutation commits and the 15-second cache drains.
    if (project)
      await client.$executeRaw`UPDATE public."GalleryAccess" SET state=state || ${JSON.stringify({ recheckUntil: Date.now() + 90_000 })}::jsonb WHERE project=${project}`;
    const entry = { ...details, id: randomUUID(), expiresAt: Date.now() + interval };
    const id = entry.id;
    await client.$executeRaw`INSERT INTO public."GalleryAccess" (project,state) VALUES (${key(id)},${JSON.stringify({ ...entry, payload: packed })}::jsonb)`;
    try {
      if (process.env.VERCEL) {
        const { send } = await import("@vercel/queue");
        await send("gallery-cleanup", { id, petal }, { delaySeconds: 301 });
      } else {
        setTimeout(
          () => withStudio(petal, () => expireRecovery(id)).catch(console.error),
          interval + 1000,
        ).unref();
      }
    } catch (error) {
      await client.$executeRaw`DELETE FROM public."GalleryAccess" WHERE project=${key(id)}`;
      throw error;
    }
    return entry;
  },
  async cancel(id: string) {
    const { prisma } = await import("./prisma");
    await prisma.$executeRaw`DELETE FROM public."GalleryAccess" WHERE project=${key(id)}`;
  },
};

export async function recentDeletions() {
  const { prisma } = await import("./prisma");
  const rows = await prisma.$queryRaw<
    { entry: RecoveryEntry }[]
  >`SELECT state - 'payload' AS entry FROM public."GalleryAccess" WHERE starts_with(project,${prefix()}) ORDER BY state->>'expiresAt' DESC`;
  const now = Date.now();
  const entries = rows.map((row) => row.entry);
  // Also pick up interrupted local timers or exhausted queue retries.
  for (const entry of entries.filter((e) => e.expiresAt <= now).slice(-3)) {
    await expireRecovery(entry.id).catch((error) => console.error("Deferred gallery cleanup", error));
  }
  return { now: Date.now(), entries: entries.filter((e) => e.expiresAt > Date.now()) };
}

async function finish(id: string, restore: boolean) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) throw new GalleryProjectError("Invalid recovery ID.");
  const { prisma } = await import("./prisma");
  const { applyRecovery } = await import("./gallery-admin-r2");
  return prisma.$transaction(
    async (tx) => {
      const [row] = await tx.$queryRaw<
        { state: RecordState }[]
      >`SELECT state FROM public."GalleryAccess" WHERE project=${key(id)} FOR UPDATE`;
      if (!row) {
        if (restore) throw new GalleryProjectError("This item has expired or was already restored.", 410);
        return;
      }
      const { payload, ...entry } = row.state;
      if (restore && entry.expiresAt <= Date.now())
        throw new GalleryProjectError("The five-minute recovery window has closed.", 410);
      if (!restore && entry.expiresAt > Date.now()) throw Error("Cleanup called before deadline.");
      const data = JSON.parse(gunzipSync(Buffer.from(payload, "base64")).toString());
      if (entry.kind === "Personal album") {
        if (restore) {
          const { project, album, index } = data as Personal;
          const { requireGallery } = await import("./gallery-admin-r2");
          const { storagePrefix } = await import("./gallery-project-r2");
          const item = await requireGallery(entry.slug);
          if (storagePrefix(entry.slug) + (item.metadata["project-id"] || "legacy") !== project)
            throw new GalleryProjectError("Restore the original gallery first.", 409);
          const [row] = await tx.$queryRaw<
            { state: { albums: Personal["album"][] } }[]
          >`SELECT state FROM public."GalleryAccess" WHERE project=${project} FOR UPDATE`;
          if (!row) throw new GalleryProjectError("Restore the project first.", 409);
          if (!row.state.albums.some((a) => a.id === album.id)) row.state.albums.splice(index, 0, album);
          await tx.$executeRaw`UPDATE public."GalleryAccess" SET state=${JSON.stringify(row.state)}::jsonb WHERE project=${project}`;
        }
      } else {
        const removedProject = await applyRecovery(entry, data, restore);
        if (removedProject) {
          await tx.$executeRaw`DELETE FROM public."GalleryAccess" WHERE project=${removedProject} OR project=${"capture:" + removedProject}`;
        }
      }
      await tx.$executeRaw`DELETE FROM public."GalleryAccess" WHERE project=${key(id)}`;
      return entry;
    },
    { timeout: 55000 },
  );
}
export const expireRecovery = (id: string) => finish(id, false);
export const restoreRecovery = (id: string) => finish(id, true);
