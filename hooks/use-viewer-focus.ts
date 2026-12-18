import { useEffect, useRef } from "react";

/** Keep focus in the viewer, without resetting it every time a photo changes. */
export function useViewerFocus(open: boolean) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const dialog = close.current?.closest('[role="dialog"]');
    if (!dialog) return;
    close.current?.focus({ preventScroll: true });
    function loop(event: KeyboardEvent) {
      if (event.key !== "Tab" || !dialog) return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>("button:enabled,a[href]")).filter(
        (el) => el.tabIndex >= 0 && el.getClientRects().length,
      );
      const first = controls[0],
        last = controls[controls.length - 1];
      if (
        first &&
        last &&
        (!dialog.contains(document.activeElement) ||
          document.activeElement === (event.shiftKey ? first : last))
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", loop);
    return () => {
      document.removeEventListener("keydown", loop);
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [open]);
  return close;
}
