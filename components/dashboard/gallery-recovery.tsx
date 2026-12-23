"use client";
import { useState, useEffect, useRef } from "react";
import { History, Undo2, X, ChevronDown } from "lucide-react";
import type { RecoveryEntry } from "@/lib/gallery-project";
import { request, errorText, galleryControl } from "./gallery-upload";

const endpoint = "/api/dashboard/recovery";
type List = { entries: RecoveryEntry[]; now: number };
export function deleted(entry?: RecoveryEntry) {
  if (entry) window.dispatchEvent(new CustomEvent("gallery-removed", { detail: entry }));
}
function remaining(end: number, now: number) {
  const sec = Math.max(0, Math.ceil((end - now) / 1000));
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
export default function RecentlyDeleted({
  busy,
  onRestore,
}: {
  busy: boolean;
  onRestore: (slug: string) => Promise<void>;
}) {
  const [open, toggle] = useState(false);
  const [entries, set] = useState<RecoveryEntry[]>([]);
  const [undo, toast] = useState<RecoveryEntry>();
  const [loading, wait] = useState("");
  const [error, warn] = useState("");
  const [now, tick] = useState(Date.now);
  const offset = useRef(0);
  const version = useRef(0);
  async function refresh() {
    const token = ++version.current;
    try {
      const result = await request<List>(endpoint);
      if (version.current !== token) return;
      offset.current = result.now - Date.now();
      tick(result.now);
      set(result.entries);
      toast((old) => result.entries.find((e) => e.id === old?.id));
    } catch (e) {
      if (token === version.current) warn(errorText(e));
    }
  }
  useEffect(() => {
    function removed(e: Event) {
      const item = (e as CustomEvent<RecoveryEntry>).detail;
      version.current++;
      warn("");
      tick(Date.now() + offset.current);
      toast(item);
      set((old) => [item, ...old]);
    }
    const focus = () => {
      void refresh();
    };
    focus();
    window.addEventListener("focus", focus);
    window.addEventListener("gallery-removed", removed);
    return () => {
      version.current++;
      window.removeEventListener("focus", focus);
      window.removeEventListener("gallery-removed", removed);
    };
  }, []);
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => toast(undefined), 12000);
    return () => clearTimeout(timer);
  }, [undo]);
  useEffect(() => {
    if (!entries.length) return;
    const timer = setInterval(() => {
      const time = Date.now() + offset.current;
      tick(time);
      set((old) => (old.some((e) => e.expiresAt <= time) ? old.filter((e) => e.expiresAt > time) : old));
    }, 1000);
    return () => clearInterval(timer);
  }, [entries.length]);
  async function restore(entry: RecoveryEntry) {
    wait(entry.id);
    warn("");
    try {
      await request(endpoint, "POST", { id: entry.id });
      version.current++;
      set((items) => items.filter((i) => i.id !== entry.id));
      toast(undefined);
      await onRestore(entry.slug);
    } catch (e) {
      warn(errorText(e));
      toggle(true);
      void refresh();
    } finally {
      wait("");
    }
  }
  return (
    <div className="recovery-drawer">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            warn("");
            void refresh();
          }
          toggle(!open);
        }}
        className="flex w-full items-center gap-2 py-2 text-sm font-medium"
      >
        <History size={17} />
        Recently deleted {entries.length > 0 && <span>({entries.length})</span>}
        <ChevronDown className="ml-auto" size={16} />
      </button>
      {open && (
        <div className="recovery-list">
          <p className="text-xs text-neutral-400">
            Recover items within 5 minutes. The timer continues after you leave.
          </p>
          {error && <p role="alert">{error}</p>}
          {!entries.length && !error && <p className="py-3 text-sm">No deleted items.</p>}
          {entries.map((e) => (
            <div key={e.id} className="recovery-entry">
              <small>
                {e.kind.replace("Album","Event").replace("album","event")}
                {e.kind !== "Gallery" && " · " + e.title}
              </small>
              <strong className="block">{e.label}</strong>
              <div className="flex items-center justify-between gap-2 pt-2">
                <time className="tabular-nums">{remaining(e.expiresAt, now)} left</time>
                <button className={galleryControl} disabled={busy || !!loading} onClick={() => restore(e)}>
                  {loading === e.id ? "Restoring…" : "Restore"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {undo && undo.expiresAt > now && (
        <div className="recovery-toast" role="status">
          <span className="min-w-0 truncate">Deleted · {undo.label}</span>
          <button className="flex items-center gap-1" disabled={busy || !!loading} onClick={() => restore(undo)}>
            <Undo2 size={17} />
            Undo
          </button>
          <button aria-label="Dismiss undo" onClick={() => toast(undefined)}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
