"use client";
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Star } from "lucide-react";
import { SectionHeading } from "./section-heading";
import { usePetal } from "./studio-context";

export type Testimonial = {
  id: string;
  image: string;
  alt: string;
  quote: string;
  name: string;
  rating: number;
};

export function TestimonialsSection({ testimonials }: { testimonials: Testimonial[] }) {
  const petal = usePetal();
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const count = testimonials.length;
  function move(amount: number) {
    const el = track.current;
    if (!el) return;
    el.scrollTo({
      left: ((index + amount + count) % count) * el.clientWidth,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }
  return (
    <section
      id="testimonials"
      className="client-stories"
      aria-labelledby="testimonials-heading"
      aria-roledescription="carousel"
      data-reveal
    >
      <div className="stories-top">
        <SectionHeading
          id="testimonials-heading"
          intro="What"
          accent={petal ? "Families" : "Couples"}
          ending="say"
        />
        {count > 1 && (
          <div className="stories-controls">
            <button aria-label="Previous testimonial" onClick={() => move(-1)}>
              <ArrowLeft size={19} />
            </button>
            <span aria-live="polite" aria-atomic="true">
              {index + 1} / {count}
            </span>
            <button aria-label="Next testimonial" onClick={() => move(1)}>
              <ArrowRight size={19} />
            </button>
          </div>
        )}
      </div>
      <div
        className="stories-track"
        ref={track}
        role="group"
        aria-label="Client reviews"
        tabIndex={count > 1 ? 0 : undefined}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.clientWidth)
            setIndex(Math.min(count - 1, Math.max(0, Math.round(el.scrollLeft / el.clientWidth))));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            move(e.key === "ArrowLeft" ? -1 : 1);
          }
        }}
      >
        {testimonials.map((t, i) => (
          <figure key={t.id} aria-hidden={index !== i}>
            <img width="400" height="500" loading="lazy" decoding="async" src={t.image} alt={t.alt} />
            <div>
              <span role="img" aria-label={t.rating + " out of 5 stars"} className="story-stars">
                {Array.from({ length: t.rating }, (_, j) => (
                  <Star key={j} size={15} fill="currentColor" aria-hidden />
                ))}
              </span>
              <blockquote className={t.quote.length > 260 ? "long-review" : ""}>“{t.quote}”</blockquote>
              <p>{t.name}</p>
            </div>
          </figure>
        ))}
      </div>
      {count > 1 && (
        <div className="story-position" aria-hidden>
          <span style={{ width: 100 / count + "%", transform: "translateX(" + index * 100 + "%)" }} />
        </div>
      )}
    </section>
  );
}
