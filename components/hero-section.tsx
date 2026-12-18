"use client";

import { useViewerFocus } from "@/hooks/use-viewer-focus";
import * as React from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import localFont from "next/font/local";
import { ZoomableLightboxImage } from "@/components/zoomable-lightbox-image";
import { useBodyScrollLock } from "@/hooks/use-body-scroll-lock";
import type { HeroContent } from "@/lib/site-content";

const dancingScript = localFont({
  src: "../public/fonts/DancingScript.woff2",
  weight: "600 700",
  variable: "--font-dancing-script",
});

type CounterProps = {
  target: number;
  label: string;
  start: boolean;
};

type HeroImage = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

/**
 * Scales its children's font-size so the rendered line
 * width matches `targetPercent` of the parent container's
 * width. Recalculates on mount and on container resize.
 */
function FitText({
  children,
  targetPercent = 0.8,
  minFontSize = 10,
  maxFontSize = 400,
  className = "",
}: {
  children: React.ReactNode;
  targetPercent?: number;
  minFontSize?: number;
  maxFontSize?: number;
  className?: string;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const textRef = React.useRef<HTMLSpanElement>(null);
  const [fontSize, setFontSize] = React.useState<number | null>(null);

  React.useLayoutEffect(() => {
    const container = containerRef.current;
    const textEl = textRef.current;
    if (!container || !textEl) return;

    const recalc = () => {
      const containerWidth = container.offsetWidth;
      if (!containerWidth) return;

      const referenceFontSize = 100;
      const previousInlineSize = textEl.style.fontSize;
      textEl.style.fontSize = `${referenceFontSize}px`;
      const textWidth = textEl.scrollWidth;
      textEl.style.fontSize = previousInlineSize;

      if (!textWidth) return;

      const targetWidth = containerWidth * targetPercent;
      const rawSize = (targetWidth / textWidth) * referenceFontSize;
      const clampedSize = Math.min(Math.max(rawSize, minFontSize), maxFontSize);

      setFontSize(clampedSize);
    };

    recalc();

    const resizeObserver = new ResizeObserver(recalc);
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
    };
  }, [targetPercent, minFontSize, maxFontSize, children]);

  return (
    <div ref={containerRef} className="w-full">
      <span
        ref={textRef}
        className={className}
        style={{
          display: "inline-block",
          whiteSpace: "nowrap",
          fontSize: fontSize ? `${fontSize}px` : undefined,
        }}
      >
        {children}
      </span>
    </div>
  );
}

function StatCard({ target, label, start }: CounterProps) {
  const [value, setValue] = React.useState(0);
  React.useEffect(() => {
    if (!start) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      setValue(target);
      return;
    }

    const duration = 1500;
    const startTime = performance.now();
    let frameId = 0;

    const update = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);

      setValue(Math.floor(eased * target));

      if (progress < 1) {
        frameId = requestAnimationFrame(update);
      } else {
        setValue(target);
      }
    };

    frameId = requestAnimationFrame(update);

    return () => cancelAnimationFrame(frameId);
  }, [start, target]);

  return (
    <div className="studio-stat">
      <strong>{value}+</strong>
      <span>{label}</span>
    </div>
  );
}

// Retry directly from the studio CDN if the optimization service is unavailable.
function HeroPhoto(props: React.ComponentProps<typeof Image>) {
  const [retry, setRetry] = React.useState(false);
  return <Image {...props} alt={props.alt} unoptimized={retry} onError={() => setRetry(true)} />;
}

export function HeroSection({ content }: { content: HeroContent }) {
  const heroRef = React.useRef<HTMLElement>(null);

  const HERO_IMAGES = React.useMemo<HeroImage[]>(
    () =>
      content.images.map((image) => ({
        src: image.url,
        alt: image.alt,
        width: image.width,
        height: image.height,
      })),
    [content.images],
  );

  const [countersStarted, setCountersStarted] = React.useState(false);

  const [lightboxIndex, setLightboxIndex] = React.useState<number | null>(null);

  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  /*
   * Tracks whether the currently open lightbox owns
   * a temporary browser history entry.
   *
   * This is what allows native browser/device Back
   * to close the lightbox instead of leaving the page.
   */
  const lightboxHistoryRef = React.useRef(false);

  /*
   * Prevents duplicate history operations when closing
   * through X / ESC while the browser is already processing
   * a popstate event.
   */
  const closingFromHistoryRef = React.useRef(false);

  React.useEffect(() => {
    const hero = heroRef.current;

    if (!hero) return;

    if (!("IntersectionObserver" in window)) {
      setCountersStarted(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;

        setCountersStarted(true);
        observer.disconnect();
      },
      {
        threshold: 0.25,
      },
    );

    observer.observe(hero);

    return () => {
      observer.disconnect();
    };
  }, []);

  /*
   * Open lightbox.
   *
   * A temporary history entry is added so that the native
   * browser/device Back action can close the lightbox.
   */
  const openLightbox = React.useCallback((index: number) => {
    if (index < 0 || index >= HERO_IMAGES.length) {
      return;
    }

    setLightboxIndex(index);

    window.history.pushState(
      {
        ...window.history.state,
        heroLightbox: true,
      },
      "",
      window.location.href,
    );

    lightboxHistoryRef.current = true;
    closingFromHistoryRef.current = false;
  }, []);

  /*
   * Close lightbox.
   *
   * If the lightbox created a history entry, go back one
   * step so the URL/history stack returns to its original state.
   *
   * popstate then performs the actual lightbox state cleanup.
   */
  const closeLightbox = React.useCallback(() => {
    if (lightboxIndex === null) return;

    if (lightboxHistoryRef.current) {
      closingFromHistoryRef.current = true;
      lightboxHistoryRef.current = false;

      window.history.back();
      return;
    }

    setLightboxIndex(null);
  }, [lightboxIndex]);

  /*
   * Native browser/device Back.
   *
   * When the user presses:
   * - browser Back
   * - Android system Back
   * - browser navigation Back
   * - iOS browser back navigation
   *
   * the temporary history entry is popped and this closes
   * the lightbox without navigating away from the page.
   */
  React.useEffect(() => {
    const handlePopState = () => {
      lightboxHistoryRef.current = false;
      closingFromHistoryRef.current = false;
      setLightboxIndex(null);
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  /*
   * Lock page scrolling while the lightbox is open.
   * Uses the same iOS-safe fixed-position scroll lock as the portfolio lightbox.
   */
  useBodyScrollLock(lightboxIndex !== null);

  /*
   * Keyboard controls:
   *
   * ESC        -> close
   * ArrowLeft  -> previous image
   * ArrowRight -> next image
   */
  React.useEffect(() => {
    if (lightboxIndex === null) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeLightbox();
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();

        setLightboxIndex((current) => {
          if (current === null) return null;

          return current === 0 ? HERO_IMAGES.length - 1 : current - 1;
        });

        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();

        setLightboxIndex((current) => {
          if (current === null) return null;

          return current === HERO_IMAGES.length - 1 ? 0 : current + 1;
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [lightboxIndex, closeLightbox]);

  const viewerClose = useViewerFocus(mounted && lightboxIndex !== null);

  /*
   * Previous image.
   */
  const showPreviousImage = React.useCallback(() => {
    setLightboxIndex((current) => {
      if (current === null) return null;

      return current === 0 ? HERO_IMAGES.length - 1 : current - 1;
    });
  }, []);

  /*
   * Next image.
   */
  const showNextImage = React.useCallback(() => {
    setLightboxIndex((current) => {
      if (current === null) return null;

      return current === HERO_IMAGES.length - 1 ? 0 : current + 1;
    });
  }, []);

  return (
    <>
      <section
        ref={heroRef}
        id="hero"
        aria-labelledby="hero-heading"
        className={`
          ${dancingScript.variable}
          relative isolate w-full overflow-visible
          px-5 pb-0
          pt-[calc(var(--header-offset,0px)+var(--header-height,100px)+var(--section-header-gap,0px))]
          sm:px-6
          lg:px-8
          [--hero-gutter:clamp(28px,4vw,72px)]
          [--hero-content-gap:clamp(20px,2.5vw,30px)]
          [--hero-visual-size:clamp(330px,42vw,580px)]
max-[1100px]:[--hero-visual-size:clamp(310px,44vw,530px)]
max-[560px]:[--hero-visual-size:none]
        `}
      >
        <div
          className="
            mx-auto grid w-full max-w-[1240px] min-w-0
            items-center
            grid-cols-[minmax(0,1fr)_minmax(0,1fr)]
            gap-[var(--hero-gutter)]
            max-[1100px]:[--hero-gutter:clamp(20px,3vw,42px)]
            max-[1100px]:[--hero-content-gap:clamp(18px,2.5vw,26px)]
            max-[1100px]:[--hero-visual-size:clamp(310px,44vw,530px)]
              max-[720px]:flex
            max-[720px]:flex-col
            max-[720px]:gap-[clamp(34px,7vw,48px)]
          "
        >
          {/* LEFT CONTENT */}
          <div
            className="
              relative z-10 flex min-w-0
              max-w-[650px] flex-col
              items-start
              gap-[var(--hero-content-gap)]
              text-left
              max-[720px]:order-2
              max-[720px]:mx-auto
              max-[720px]:w-full
              max-[720px]:max-w-[680px]
              max-[720px]:items-center
              max-[720px]:text-center
              max-[720px]:[--hero-content-gap:clamp(18px,4vw,24px)]
              max-[480px]:[--hero-content-gap:18px]
            "
          >
            <p
              data-reveal
              data-reveal-delay="80"
              className="
    relative m-0 w-max max-w-full
    pl-[22px]
    leading-[1.65]
    text-[rgba(var(--cream-rgb),.82)]
    before:absolute
    before:left-0
    before:top-[.5em]
    before:h-[calc(100%_-_1em)]
    before:w-0.5
    before:rounded-full
    before:bg-[linear-gradient(180deg,var(--secondary-light),var(--secondary))]
    before:shadow-[0_0_12px_rgba(184,151,93,.16)]
    max-[720px]:mx-auto
    max-[720px]:pl-5
    max-[720px]:text-center
    max-[720px]:before:left-0
    max-[720px]:before:top-1/2
    max-[720px]:before:h-[2.4em]
    max-[720px]:before:-translate-y-1/2
    max-[480px]:pl-4
  "
            >
              <span
                className="
      block text-balance
      pl-[3px]
      font-[family-name:var(--font-dancing-script)] font-bold
      tracking-[.005em]
      text-[clamp(1.1rem,calc(.7vw+.9rem),2.15rem)]
      max-[1100px]:text-[clamp(1rem,2vw,1.7rem)]
      max-[720px]:text-[clamp(.95rem,3.4vw,1.5rem)]
      max-[480px]:text-[clamp(.8rem,4.3vw,1.2rem)]
      bg-[linear-gradient(90deg,var(--secondary-dark)_0%,var(--secondary)_38%,var(--secondary-light)_72%,var(--cream)_100%)]
      bg-clip-text text-transparent
      drop-shadow-[0_1px_1px_rgba(0,0,0,.35)]
    "
              >
                {content.tagline}
              </span>
            </p>

            <h1
              id="hero-heading"
              data-reveal
              className="
                m-0 w-full max-w-full
                font-display font-semibold
                leading-[.9]
                tracking-[-.03em]
                text-[var(--cream)]
              "
            >
              <FitText targetPercent={0.8} minFontSize={32} maxFontSize={140}>
                <span className="italic">{content.headlineItalic}</span>{" "}
                <span className="font-brand text-[var(--secondary)]">{content.headlineBrand}</span>
              </FitText>
              <FitText targetPercent={0.5} minFontSize={20} maxFontSize={110} className="italic">
                {content.headlineLine2}
              </FitText>
            </h1>

            <div
              data-reveal
              data-reveal-delay="160"
              className="
              
                flex w-full flex-col
                items-start
                gap-[var(--hero-content-gap)]
                max-[720px]:items-center
              "
            >
              {/* COUNTERS */}
              <div className="studio-stats">
                {content.stats.map((stat, index) =>
                  stat.value === 0 ? (
                    <span
                      key={index}
                      className="border-y border-current/20 py-3 text-center font-display text-lg italic"
                    >
                      {stat.label}
                    </span>
                  ) : (
                    <StatCard
                      key={index}
                      target={stat.value}
                      label={stat.label}
                      start={countersStarted}
                    />
                  ),
                )}
              </div>

              {/* ACTION BUTTONS */}
              <div
                className="
                  flex w-full
                  max-w-[520px]
                  flex-row flex-nowrap
                  gap-[clamp(8px,1.2vw,14px)]
                  [container-type:inline-size]
                  overflow-visible
                  max-[1100px]:max-w-[480px]
                  max-[720px]:mx-auto
                  max-[720px]:max-w-[520px]
                "
              >
                <Button
                  asChild
                  className="
                    !min-w-0
                    flex-1
                    hero-cta-button
                    max-[720px]:!flex-1
                    max-[720px]:!basis-0
                    max-[720px]:!w-0
                    !border-[var(--secondary)]
                    !bg-[var(--secondary)]
                    !text-[var(--primary-darkest)]
                    !shadow-[0_14px_40px_rgba(0,0,0,.20)]
                    hover:!border-[var(--secondary-light)]
                    hover:!bg-[var(--secondary-light)]
                    hover:!shadow-[0_18px_48px_rgba(0,0,0,.26)]
                  "
                  style={
                    {
                      "--btn-padding-x": "clamp(10px, 6cqw, 34px)",
                      "--btn-font-size": "clamp(.6rem, 3.2cqw, .88rem)",
                      "--btn-letter-spacing": "clamp(.02em, .6cqw, .14em)",
                      "--btn-min-height": "clamp(40px, 13cqw, 60px)",
                    } as React.CSSProperties
                  }
                >
                  <a href="/quote" className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
                    {content.primaryCta}
                  </a>
                </Button>

                <Button
                  asChild
                  variant="secondary"
                  className="!min-w-0 flex-1 hero-cta-button max-[720px]:!flex-1 max-[720px]:!basis-0 max-[720px]:!w-0"
                  style={
                    {
                      "--btn-padding-x": "clamp(10px, 6cqw, 34px)",
                      "--btn-font-size": "clamp(.6rem, 3.2cqw, .88rem)",
                      "--btn-letter-spacing": "clamp(.02em, .6cqw, .14em)",
                      "--btn-min-height": "clamp(40px, 13cqw, 60px)",
                    } as React.CSSProperties
                  }
                >
                  <a
                    href="#portfolio"
                    className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap"
                  >
                    {content.secondaryCta}
                  </a>
                </Button>
              </div>
            </div>
          </div>

          <div className="portrait-study" data-reveal data-reveal-delay="100">
            {HERO_IMAGES.map((image, index) => (
              <button
                type="button"
                key={index}
                aria-label={
                  index === 0 ? "Open main photograph" : `Open photo ${index + 1}: ${image.alt}`
                }
                onClick={() => openLightbox(index)}
              >
                <HeroPhoto
                  key={image.src}
                  src={index ? content.images[index].thumbUrl || image.src : image.src}
                  alt={image.alt}
                  width={image.width}
                  height={image.height}
                  draggable={false}
                  preload={index === 0}
                  loading={index ? "eager" : undefined}
                  sizes={
                    index
                      ? "(max-width: 720px) 24vw, 150px"
                      : "(max-width: 720px) 65vw, (max-width: 1200px) 34vw, 420px"
                  }
                />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* FULL-SCREEN LIGHTBOX */}
      {mounted &&
        lightboxIndex !== null &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Image viewer"
            className="
              fixed inset-0 z-[999999]
              flex items-center justify-center
              bg-black/95 p-4 backdrop-blur-sm
              sm:p-6 lg:p-10
            "
            style={{ overscrollBehavior: "none" }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                closeLightbox();
              }
            }}
          >
            {/* SINGLE CLOSE CONTROL */}
            <button
              ref={viewerClose}
              type="button"
              onClick={closeLightbox}
              aria-label="Close image viewer"
              className="
                absolute right-4 top-4 z-50
                flex size-11 items-center justify-center
                rounded-full border border-white/15 bg-black/50
                text-white backdrop-blur-md transition
                hover:bg-white/10
                focus-visible:outline-none focus-visible:ring-2
                focus-visible:ring-white/80
                sm:right-6 sm:top-6
              "
            >
              <X className="size-5" />
            </button>

            {/* PREVIOUS */}
            <button
              type="button"
              onClick={showPreviousImage}
              aria-label="Previous image"
              className="
                absolute left-3 top-1/2 z-40
                flex size-10 -translate-y-1/2 items-center justify-center
                rounded-full border border-white/10 bg-black/35
                text-2xl text-white backdrop-blur-md transition
                hover:bg-white/10
                focus-visible:outline-none focus-visible:ring-2
                focus-visible:ring-white/80
                sm:left-6 sm:size-11
              "
            >
              ‹
            </button>

            {/* NEXT */}
            <button
              type="button"
              onClick={showNextImage}
              aria-label="Next image"
              className="
                absolute right-3 top-1/2 z-40
                flex size-10 -translate-y-1/2 items-center justify-center
                rounded-full border border-white/10 bg-black/35
                text-2xl text-white backdrop-blur-md transition
                hover:bg-white/10
                focus-visible:outline-none focus-visible:ring-2
                focus-visible:ring-white/80
                sm:right-6 sm:size-11
              "
            >
              ›
            </button>

            {/* IMAGE */}
            <div
              className="
                relative flex h-full w-full items-center justify-center
                overflow-hidden px-8 py-12
                sm:px-14 sm:py-14
              "
            >
              <ZoomableLightboxImage
                key={HERO_IMAGES[lightboxIndex].src}
                src={HERO_IMAGES[lightboxIndex].src}
                alt={HERO_IMAGES[lightboxIndex].alt}
                width={HERO_IMAGES[lightboxIndex].width}
                height={HERO_IMAGES[lightboxIndex].height}
                onSwipePrev={showPreviousImage}
                onSwipeNext={showNextImage}
                preload
                sizes="100vw"
                className="
                  max-h-[calc(100svh-7rem)]
                  max-w-[calc(100vw-4rem)]
                  w-auto rounded-[28px] object-contain
                  shadow-[0_24px_80px_rgba(0,0,0,.45)]
                  sm:max-h-[calc(100svh-6rem)]
                  sm:max-w-[calc(100vw-8rem)]
                "
              />
            </div>

            {/* IMAGE COUNTER */}
            <div
              aria-live="polite"
              className="
                pointer-events-none absolute bottom-5 left-1/2
                -translate-x-1/2 rounded-full border border-white/10
                bg-black/45 px-3 py-1.5 text-xs tracking-[.12em]
                text-white/75 backdrop-blur-md
              "
            >
              {lightboxIndex + 1} / {HERO_IMAGES.length}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export default HeroSection;
