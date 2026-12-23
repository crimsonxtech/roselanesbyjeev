import { parse } from "exifr";

// Keep camera wall time when the camera did not record a UTC offset.
export async function captureDate(bytes: Uint8Array): Promise<string | null> {
  try {
    const tags = await parse(bytes, {
      pick: ["DateTimeOriginal", "OffsetTimeOriginal", "SubSecTimeOriginal"],
      reviveValues: false,
    });
    const parts = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)$/.exec(tags?.DateTimeOriginal);
    if (!parts || parts[1] === "0000") return null;
    const offset = /^[+-]\d\d:\d\d$/.test(tags.OffsetTimeOriginal) ? tags.OffsetTimeOriginal : "Z";
    const fraction = String(tags.SubSecTimeOriginal ?? "").match(/^\d{1,3}/)?.[0] || "0";
    const time = parts[1] + "-" + parts[2] + "-" + parts[3] + "T" + parts[4] + "." + fraction + offset;
    return new Date(time).toISOString();
  } catch {
    // Missing, malformed or unsupported EXIF must never prevent upload.
    return null;
  }
}
