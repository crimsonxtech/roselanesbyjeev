import { withStudio } from "@/lib/studio-server";
import { studioOrigin, isPetalHost } from "@/lib/studios";
import "./dashboard.css";
import { StudioProvider } from "@/components/studio-context";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { studioDb } from "@/lib/prisma";
import { KanbanBoard } from "@/components/dashboard/kanban-board";
import { GalleryProjects } from "@/components/dashboard/gallery-projects";
import { DashboardTabs } from "@/components/dashboard/dashboard-tabs";
import { PortfolioTabs } from "@/components/dashboard/portfolio-tabs";
import { PortfolioManager } from "@/components/dashboard/portfolio-manager";
import { TestimonialsManager } from "@/components/dashboard/testimonials-manager";
import { HeroEditor } from "@/components/dashboard/hero-editor";
import { AboutEditor } from "@/components/dashboard/about-editor";
import { ContactEditor } from "@/components/dashboard/contact-editor";
import { toDTO } from "@/lib/testimonials";
import { toPortfolioDTO } from "@/lib/portfolio-dto";
import { isGalleryAdmin } from "@/lib/require-session";
import { getSection } from "@/lib/site-content-server";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ studio?: string; section?: string; view?: string }>;
}) {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "";
  const { section, view, studio } = await searchParams;
  if (isPetalHost(host)) {
    const url = new URL("/dashboard", studioOrigin(false, host));
    url.searchParams.set("studio", "petalstories");
    if (section) url.searchParams.set("section", section);
    if (view) url.searchParams.set("view", view);
    redirect(url.href);
  }
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) redirect(studio === "petalstories" ? "/login?studio=petalstories" : "/login");
  const petal = studio === "petalstories";
  const origin = studioOrigin(petal, host);

  const active =
    section === "portfolio" || section === "gallery" ? section : "studio";

  const portfolioView =
    view === "gallery"
      ? "gallery"
      : view === "testimonials"
        ? "testimonials"
        : view === "about"
          ? "about"
          : view === "contact"
            ? "contact"
            : "home";

  return (
    <div
      data-dashboard
      className="min-h-screen bg-neutral-950 p-6 text-neutral-100"
    >
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <span className="text-xs uppercase tracking-widest text-neutral-400">Managing</span>
        {["Roselanes by Jeev", "Petal Stories"].map((name, index) => {
          const selected = petal === Boolean(index);
          const query = new URLSearchParams({ section: active, view: portfolioView });
          if (index) query.set("studio", "petalstories");
          return <a key={name} href={`/dashboard?${query}`} aria-current={selected ? "true" : undefined}
            className={`rounded-full border px-4 py-2 text-sm ${selected
              ? index ? "bg-rose-200 text-rose-950" : "bg-amber-100 text-red-950"
              : "border-neutral-700 text-neutral-300"}`}>{name}</a>;
        })}
        <a href={origin} target="_blank" rel="noreferrer" className="text-sm underline">View website ↗</a>
      </div>
      <StudioProvider value={petal}>
      <DashboardTabs active={active} petal={petal} />

      {active === "studio" && await withStudio(petal, StudioSection)}
      {active === "gallery" && (
        isGalleryAdmin(session.user.email) ? <GalleryProjects origin={origin} /> :
          <p className="text-sm text-neutral-300">This account does not have access to client galleries.</p>
      )}

      {active === "portfolio" && (
        await withStudio(petal, () => PortfolioSection({ view: portfolioView, petal }))
      )}
      </StudioProvider>
    </div>
  );
}

async function StudioSection() {
  const quotes = await studioDb().quote.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      events: { include: { services: true } },
      addOns: true,
    },
  });

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Requests</h1>
      <KanbanBoard quotes={quotes} />
    </>
  );
}

async function PortfolioSection({
  view, petal,
}: {
  petal: boolean;
  view: "home" | "gallery" | "testimonials" | "about" | "contact";
}) {
  return (
    <>
      <PortfolioTabs active={view} petal={petal} />

      {view === "home" && await HomeView()}
      {view === "gallery" && await GalleryView()}
      {view === "testimonials" && await TestimonialsView()}
      {view === "about" && await AboutView()}
      {view === "contact" && await ContactView()}
    </>
  );
}

async function HomeView() {
  const hero = await getSection("hero");

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Home page</h1>
      <HeroEditor initial={hero} />
    </>
  );
}

async function GalleryView() {
  const images = await studioDb().portfolioImage.findMany({
    orderBy: { position: "asc" },
  });

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Gallery</h1>
      <PortfolioManager initial={images.map(toPortfolioDTO)} />
    </>
  );
}

async function TestimonialsView() {
  const testimonials = await studioDb().testimonial.findMany({
    orderBy: { position: "asc" },
  });

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Testimonials</h1>
      <TestimonialsManager initial={testimonials.map(toDTO)} />
    </>
  );
}

async function AboutView() {
  const about = await getSection("about");

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">About</h1>
      <AboutEditor initial={about} />
    </>
  );
}

async function ContactView() {
  const contact = await getSection("contact");

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Contact</h1>
      <ContactEditor initial={contact} />
    </>
  );
}