import { albumSlug, projectSlug } from "@/lib/gallery-project";
import type { Job } from "./gallery-jobs";
import { PIXORA_CONFIG } from "@/components/pixora/lib/config";
import type { Gallery } from "@/components/pixora/lib/types";

// A snapshot of ready references lives only in the new admin tab. No publish or upload.
export function previewDraft(job: Job, petal: boolean) {
  const project = projectSlug(job.link || job.name);
  const studio = petal ? "petalstories" : "roselanesbyjeev";
  const albums = job.albums.flatMap((a) => {
    const id = albumSlug(a.name);
    const photos = a.photos.flatMap((p) => {
      if (!p.result) return [];
      const src = (kind: string) =>
        "/api/dashboard/gallery-media?key=" +
        encodeURIComponent(
          [petal ? "petalstories" : PIXORA_CONFIG.PREFIX, project, id, kind, p.id + ".webp"].join("/"),
        );
      return [
        {
          id: p.id,
          name: p.result.name,
          width: p.result.width,
          height: p.result.height,
          thumb: src("thumb"),
          display: src("display"),
        },
      ];
    });
    const cover = photos.find(photo => photo.id === a.coverId) ?? photos[0];
    return photos.length
      ? [
          {
            id,
            name: a.name,
            coverImage: cover.display,
            thumbnail: cover.thumb,
            sections: [{ name: "Photos", photos }],
          },
        ]
      : [];
  });
  if (!albums.length || !project) return;
  const gallery: Gallery = { layout:job.direct===undefined?undefined:job.direct?"direct":"albums", projectName: job.name, coverImage: albums[0].coverImage, albums };
  const tab = window.open("about:blank", "_blank");
  if (!tab) throw Error("Allow popups to preview the draft.");
  try {
    tab.opener = null;
    tab.sessionStorage.setItem("gallery-draft:" + studio + ":" + project, JSON.stringify(gallery));
    tab.location.replace("/dashboard/preview?" + new URLSearchParams({ studio, project, draft: "1" }));
  } catch {
    tab.close();
    throw Error("Cannot open this draft. Check browser storage permissions.");
  }
}
