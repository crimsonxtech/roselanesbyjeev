import "./portfolio.css";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { isPetalHost, studioOrigin } from "@/lib/studios";
import { withStudio, isPetal } from "@/lib/studio-server";
import ContactSection from "@/components/contact-section";
import AboutSection from "@/components/about-section";
import HeroSection from "@/components/hero-section";
import { SiteBackground } from "@/components/site-background";
import SiteHeader from "@/components/site-header";
import { TestimonialsSection } from "@/components/testimonials-section";
import { QuoteSection } from "@/components/quote-section";
import { PortfolioSection } from "@/components/portfolio-section";
import Footer from "@/components/footer";
import { studioDb } from "@/lib/prisma";
import { toPortfolioDTO } from "@/lib/portfolio-dto";
import { getSiteContent } from "@/lib/site-content-server";

export async function generateMetadata(): Promise<Metadata> {
  const petal = isPetalHost((await headers()).get("host"));
  const url = petal ? "https://petalstories.roselanesbyjeev.in/" : "https://www.roselanesbyjeev.in/";
  const title = petal
    ? "Petal Stories | Maternity & Family Photography in Hyderabad"
    : "Roselanes by Jeev | Wedding Photography in Hyderabad";
  const description = petal
    ? "Explore maternity, newborn and family portraits by Petal Stories in Hyderabad. View our work and plan your session."
    : "Explore wedding and lifestyle photography by Roselanes by Jeev in Hyderabad. Browse the portfolio and request a custom quote.";
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, title, description },
  };
}

export default async function Page() {
  const host = (await headers()).get("host") ?? "";
  const petal = isPetalHost(host);
  return withStudio(petal, () => renderStudio(studioOrigin(!petal, host)));
}

async function renderStudio(sibling: string) {
  const [images, testimonials, content] = await Promise.all([
    studioDb().portfolioImage.findMany({
      select: { id: true, assetId: true, width: true, height: true, alt: true },
      orderBy: { position: "asc" },
    }),
    studioDb().testimonial.findMany({
      select: { id: true, imageUrl: true, name: true, review: true, rating: true },
      orderBy: { position: "asc" },
    }),
    getSiteContent(),
  ]);

  return (
    <>
      <SiteBackground />
      <SiteHeader sibling={sibling} hasReviews={!!testimonials.length} />

      <main className="relative z-[1] min-h-screen">
        <HeroSection content={content.hero} />
        {images.length > 0 && <PortfolioSection images={images.map(toPortfolioDTO)} />}
        {!images.length && (
          <section id="portfolio" className="mx-auto max-w-5xl px-6 py-24 text-center">
            <h2 className="font-display text-5xl italic">
              {isPetal() ? "Family portraits" : "Wedding & lifestyle photography"}
            </h2>
            <p className="mx-auto mt-5 max-w-lg">
              We’re updating our collection.{" "}
              <a className="underline" href="#contact">
                Get in touch
              </a>{" "}
              to request a sample gallery.
            </p>
          </section>
        )}
        <QuoteSection instagramUrl={content.contact.instagramUrl} instagramHandle={content.contact.instagramHandle} />
        {testimonials.length > 0 && (
          <TestimonialsSection
            testimonials={testimonials.map((t) => ({
              id: t.id,
              image: t.imageUrl,
              alt: t.name,
              quote: t.review,
              name: t.name,
              rating: t.rating,
            }))}
          />
        )}
        <AboutSection content={content.about} />
        <ContactSection content={content.contact} />
      </main>
      <Footer contact={content.contact} sibling={sibling} hasReviews={!!testimonials.length} />
    </>
  );
}
