"use client";
import { useRef, useEffect, type MouseEvent as ReactMouseEvent } from "react";

// Use the displayed sequence for ranges. In the editor this can be a temporary
// sort or a drag preview, while the submitted IDs refer to the saved sequence.
export function usePhotoSelection<T extends number | string>(
  order: T[],
  selected: T[],
  update: (values: T[]) => void,
  scope: unknown,
) {
  const anchor = useRef<T | undefined>(undefined);
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    anchor.current = undefined;
    return () => stop.current?.();
  }, [scope]);
  function clear() {
    stop.current?.();
    anchor.current = undefined;
    update([]);
  }
  function toggle(id: T, shift = false) {
    const from = anchor.current === undefined ? -1 : order.indexOf(anchor.current);
    const to = order.indexOf(id);
    if (shift && from >= 0 && to >= 0) {
      update([...new Set([...selected, ...order.slice(Math.min(from, to), Math.max(from, to) + 1)])]);
    } else {
      anchor.current = id;
      update(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    }
  }
  function begin(e: ReactMouseEvent<HTMLDivElement>, mode: boolean) {
    const target = e.target as HTMLElement;
    if (
      e.button !== 0 ||
      target.closest("input,.photo-tools,.photo-actions,.photo-caption,label") ||
      (!mode && !e.shiftKey && target.closest("[data-pick]"))
    )
      return;
    const root = e.currentTarget;
    e.stopPropagation();
    e.preventDefault();
    stop.current?.();
    const bounds = root.getBoundingClientRect();
    const x0 = e.clientX - bounds.left,
      y0 = e.clientY - bounds.top;
    let x = e.clientX,
      y = e.clientY,
      frame = 0,
      drawing = false;
    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "fixed",
      pointerEvents: "none",
      zIndex: "80",
      background: "rgba(78,109,230,.17)",
      border: "1px solid #6083ef",
      borderRadius: "4px",
    });
    const editor = root.closest<HTMLElement>(".gallery-editor-scroll");
    const panel =
      root.closest<HTMLElement>("[data-pick-scroll]") ??
      (editor && matchMedia("(min-width:64rem)").matches ? editor : root.closest<HTMLElement>(".gallery-columns"));
    const seen = new Map<number, number[]>();
    let last = "";
    function draw() {
      frame = 0;
      const r = root.getBoundingClientRect();
      const a = r.left + x0,
        b = r.top + y0;
      if (!drawing && Math.hypot(x - a, y - b) < 5) return;
      if (!drawing) {
        drawing = true;
        document.body.append(box);
      }
      const left = Math.min(x, a),
        right = Math.max(x, a),
        top = Math.min(y, b),
        bottom = Math.max(y, b);
      Object.assign(box.style, {
        left: left + "px",
        top: top + "px",
        width: right - left + "px",
        height: bottom - top + "px",
      });
      for (const tile of root.querySelectorAll<HTMLElement>("[data-pick]")) {
        const n = Number(tile.dataset.pick);
        if (!seen.has(n)) {
          const t = tile.getBoundingClientRect();
          seen.set(n, [t.left - r.left, t.top - r.top, t.right - r.left, t.bottom - r.top]);
        }
      }
      const hits: number[] = [];
      for (const [i, [l, t, h, v]] of seen)
        if (h + r.left > left && l + r.left < right && v + r.top > top && t + r.top < bottom) hits.push(i);
      const key = ":" + hits.join();
      if (key !== last) {
        last = key;
        const ids = hits.map((i) => order[i]);
        if (ids.length) anchor.current = ids[0];
        update([...new Set([...selected, ...ids])]);
      }
      const area = panel?.getBoundingClientRect();
      const dy = y < (area?.top ?? 0) + 45 ? -16 : y > (area?.bottom ?? innerHeight) - 40 ? 16 : 0;
      if (dy) {
        const scroller = panel ?? document.scrollingElement!;
        const prev = scroller.scrollTop;
        scroller.scrollTop += dy;
        if (scroller.scrollTop !== prev) frame = requestAnimationFrame(draw);
      }
    }
    function move(event: MouseEvent) {
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(draw);
    }
    function finish() {
      cancelAnimationFrame(frame);
      box.remove();
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      window.removeEventListener("blur", finish);
      document.removeEventListener("keydown", escape);
      stop.current = undefined;
    }
    function escape(k: KeyboardEvent) {
      if (k.key === "Escape") finish();
    }
    function up(event: MouseEvent) {
      x = event.clientX;
      y = event.clientY;
      cancelAnimationFrame(frame);
      draw();
      finish();
      if (drawing) {
        const suppress = (ev: MouseEvent) => {
          ev.stopImmediatePropagation();
          ev.preventDefault();
        };
        document.addEventListener("click", suppress, { capture: true, once: true });
        setTimeout(() => document.removeEventListener("click", suppress, true), 0);
      }
    }
    stop.current = finish;
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
    window.addEventListener("blur", finish);
    document.addEventListener("keydown", escape);
  }
  return { toggle, clear, begin };
}
