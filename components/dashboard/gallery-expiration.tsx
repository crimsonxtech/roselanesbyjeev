"use client";
import { useState } from "react";
import { CalendarClock, Pause, Play } from "lucide-react";
import { extendDate, localDateTime } from "@/lib/gallery-expiration";
import { galleryControl, galleryInput, galleryPrimary } from "./gallery-upload";

type Dates = { expiresAt?: string; remainingMs?: number; renewedAt?: string; createdAt?: string };
export function GalleryExpiration({
  data,
  busy,
  change,
}: {
  data: Dates;
  busy: boolean;
  change: (body: object) => Promise<void>;
}) {
  const expiry = data.expiresAt ? new Date(data.expiresAt) : undefined;
  const paused = data.remainingMs !== undefined;
  const expired = expiry && +expiry <= Date.now();
  const [date, setDate] = useState(() => (expiry ? localDateTime(expiry) : ""));
  const [dirty, edit] = useState(false);
  const minutes = Math.ceil((data.remainingMs ?? 0) / 60000);
  const remaining = [
    Math.floor(minutes / 1440) + "d",
    Math.floor((minutes % 1440) / 60) + "h",
    (minutes % 60) + "m",
  ]
    .filter((v) => !v.startsWith("0"))
    .join(" ");
  const status = paused
    ? "Paused · " + remaining + " remaining"
    : expiry
      ? (expired ? "Expired " : "Until ") + expiry.toLocaleString()
      : "No expiration";
  function add(months: number) {
    const now = new Date();
    const start = date ? new Date(date) : new Date(+now + (data.remainingMs ?? 0));
    setDate(localDateTime(extendDate(start > now ? start : now, months)));
    edit(true);
  }
  return (
    <section className="gallery-panel expiry-card space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <CalendarClock size={19} />
        <h3>Expiration</h3>
        <span className="console-badge">{status}</span>
      </div>
      <p className="muted">
        {data.createdAt && "Created " + new Date(data.createdAt).toLocaleDateString()}
        {data.renewedAt && " · Last renewed " + new Date(data.renewedAt).toLocaleDateString()}
      </p>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const time = new Date(date);
          if (
            +time <= Date.now() &&
            !confirm("Expire this gallery now? Viewers will lose access until you renew it.")
          )
            return;
          void change({ action: "expiry", expiresAt: time.toISOString() });
        }}
      >
        <div className="flex flex-wrap gap-2 items-end">
          <label className="grid gap-2">
            Expires in {Intl.DateTimeFormat().resolvedOptions().timeZone}
            <input
              required
              type="datetime-local"
              className={galleryInput}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                edit(true);
              }}
            />
          </label>
          <button className={galleryPrimary} disabled={busy || !dirty || !date}>
            {paused ? "Set date and resume" : expired ? "Renew gallery" : "Save expiration"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {[1, 3, 6, 12].map((n) => (
            <button key={n} className={galleryControl} type="button" disabled={busy} onClick={() => add(n)}>
              + {n === 12 ? "1 year" : n + " month" + (n === 1 ? "" : "s")}
            </button>
          ))}
        </div>
        <p className="muted">
          {dirty
            ? "Review the new date and save to apply it."
            : "Pick an earlier or later date. Extensions start from the current deadline or today if it has passed."}
        </p>
      </form>
      {(expiry || paused) && (
        <div className="space-y-2 border-t border-neutral-800 pt-4">
          <div className="flex flex-wrap gap-2">
            {!expired && (
              <button
                disabled={busy}
                className={galleryControl + " inline-flex items-center gap-2"}
                onClick={() => change({ action: paused ? "resume-expiry" : "pause-expiry" })}
              >
                {paused ? <Play size={15} /> : <Pause size={15} />}
                {paused ? "Resume expiration" : "Pause expiration"}
              </button>
            )}
            <button
              disabled={busy}
              className={galleryControl}
              onClick={() => {
                if (confirm("Keep this gallery accessible without an end date?"))
                  void change({ action: "expiry", expiresAt: null });
              }}
            >
              Remove expiration
            </button>
          </div>
          {!expired && (
            <p className="muted">Pausing freezes the countdown. Clients can still access the gallery.</p>
          )}
        </div>
      )}
    </section>
  );
}
