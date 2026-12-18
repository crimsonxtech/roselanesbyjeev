"use client";

import * as React from "react";

/**
 * Locks page scroll while `active` is true — safe for iOS Safari.
 *
 * `body.style.overflow = "hidden"` alone does NOT stop scrolling on iOS
 * Safari: the page can still be dragged via touch (rubber-band/bounce),
 * and because Safari's address bar grows/shrinks as you scroll, the
 * layout viewport height changes mid-gesture and briefly reveals the
 * page underneath a fixed-position overlay.
 *
 * This hook uses the standard workaround: freeze the body in place with
 * `position: fixed` (so there is nothing left to scroll or reflow), and
 * restore the exact scroll position on unlock. It also blocks stray
 * `touchmove` events anywhere outside an allowed scrollable region, as a
 * second line of defense against overscroll chaining.
 *
 * Supports nesting (e.g. a lightbox opened while another modal is open)
 * via a shared lock counter, so the outer lock isn't released early.
 *
 * @param active     Whether the lock should be engaged.
 * @param allowedRef Optional ref to an element that should still be
 *                    scrollable/touchable while locked (e.g. the
 *                    lightbox's own scrollable panel, or a form inside
 *                    a modal). Touches inside it are left alone.
 */
export function useBodyScrollLock(
  active: boolean,
  allowedRef?: React.RefObject<HTMLElement | null>,
) {
  React.useLayoutEffect(() => {
    if (!active) return;

    const { body, documentElement: html } = document;

    lockCount += 1;

    if (lockCount === 1) {
      savedScrollY = window.scrollY || window.pageYOffset || 0;

      // Keep the scrollbar gutter in place for both fixed and normal content.
      // The pinned body stops scrolling, so only the scrollbar paint must change.
      html.classList.add("lightbox-scrollbar-hidden");

      body.style.position = "fixed";
      body.style.top = `-${savedScrollY}px`;
      body.style.left = "0";
      body.style.right = "0";
      body.style.width = "100%";
      body.style.overflow = "hidden";

      // Defense in depth: stop overscroll/rubber-band chaining even if
      // something manages to move outside the fixed body (e.g. during
      // the brief window while Safari animates its toolbar).
      html.style.overscrollBehaviorY = "none";
      (body.style as CSSStyleDeclaration).overscrollBehaviorY = "none";
    }

    const preventBackgroundTouchMove = (event: TouchEvent) => {
      const target = event.target as Node;
      const allowedEl = allowedRef?.current;

      if (allowedEl && allowedEl.contains(target)) {
        // Let the designated scrollable area handle its own touches.
        return;
      }

      // Radix (Select, Popover, DropdownMenu, ...) portals its content
      // straight to <body> via SelectPrimitive.Portal, so it lives
      // outside allowedRef's subtree even though it's visually part of
      // the modal. Without this, swiping inside an open Select's
      // dropdown gets blocked by this same lock on any touch browser
      // (not just iOS) — the wheel-based desktop path never hits this
      // listener, which is why it "only breaks on mobile".
      if (
        target instanceof Element &&
        target.closest("[data-radix-popper-content-wrapper]")
      ) {
        return;
      }

      event.preventDefault();
    };

    document.addEventListener("touchmove", preventBackgroundTouchMove, {
      passive: false,
    });

    return () => {
      document.removeEventListener("touchmove", preventBackgroundTouchMove);

      lockCount = Math.max(0, lockCount - 1);

      if (lockCount === 0) {
        body.style.position = "";
        body.style.top = "";
        body.style.left = "";
        body.style.right = "";
        body.style.width = "";
        body.style.overflow = "";
        html.style.overscrollBehaviorY = "";
        (body.style as CSSStyleDeclaration).overscrollBehaviorY = "";
        html.classList.remove("lightbox-scrollbar-hidden");

        // The site enables smooth anchor scrolling globally. Unlocking a
        // modal must restore its saved position immediately, otherwise the
        // browser visibly scrolls from the top before the page settles.
        const previousScrollBehavior = html.style.scrollBehavior;
        html.style.scrollBehavior = "auto";
        window.scrollTo(0, savedScrollY);
        html.style.scrollBehavior = previousScrollBehavior;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}

// Module-level so multiple locks (nested modals) share one counter and
// only the outermost open/close actually touches the DOM/scroll position.
let lockCount = 0;
let savedScrollY = 0;

/** Keep the page at its original width while the viewer spans the scrollbar. */
export function useImageViewerLock(active: boolean, closing = false) {
  const locked = active && !closing;
  React.useLayoutEffect(() => {
    if (!locked) return;
    const root = document.documentElement;
    const gap = window.innerWidth - root.clientWidth;
    root.style.setProperty("--viewer-scrollbar", `${gap}px`);
    root.classList.add("image-viewer-open");
    return () => {
      root.classList.remove("image-viewer-open");
      root.style.removeProperty("--viewer-scrollbar");
    };
  }, [locked]);

  useBodyScrollLock(locked);

  // Restore the real scrollbar immediately, but keep the target thumbnail
  // stationary under the returning image during the closing animation.
  React.useLayoutEffect(() => {
    if (!closing) return;
    const preventScroll = (event: Event) => event.preventDefault();
    window.addEventListener("wheel", preventScroll, { passive: false });
    window.addEventListener("touchmove", preventScroll, { passive: false });
    return () => {
      window.removeEventListener("wheel", preventScroll);
      window.removeEventListener("touchmove", preventScroll);
    };
  }, [closing]);
}
