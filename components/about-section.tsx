import type { AboutContent } from "@/lib/site-content";
import { SectionHeading } from "./section-heading";
import { Button } from "@/components/ui/button";

export default function AboutSection({ content }: { content: AboutContent }) {
  const { image } = content;
  return (
    <section id="about" aria-labelledby="about-heading" className="studio-story">
      <figure data-reveal>
        <div className="story-portrait">
          <img
            src={image.url}
            alt={image.alt}
            width={image.width}
            height={image.height}
            loading="lazy"
            decoding="async"
          />
        </div>
        <figcaption>
          <strong>{content.founderName}</strong>
          <span>{content.founderTitle}</span>
        </figcaption>
      </figure>
      <div className="story-copy" data-reveal>
        <SectionHeading id="about-heading" intro={content.headingItalic} accent={content.headingBrand} />
        <p>{content.intro}</p>
        <blockquote>{content.quote}</blockquote>
        <p>{content.story}</p>
        <div className="story-actions">
          <Button asChild>
            <a href="#contact">{content.primaryCta}</a>
          </Button>
          <a href="#portfolio">{content.secondaryCta}</a>
        </div>
      </div>
    </section>
  );
}
