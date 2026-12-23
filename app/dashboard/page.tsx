import { withStudio } from "@/lib/studio-server";
import { studioOrigin, isPetalHost } from "@/lib/studios";
import "./dashboard.css";
import "./console.css";
import Link from "next/link";
import { ConsoleHome } from "@/components/dashboard/console-home";
import { portfolioTabs, consoleUrl } from "@/components/dashboard/console-links";
import { QuoteEditor } from "@/components/dashboard/quote-editor";
import { StudioProvider, StudioOriginProvider } from "@/components/studio-context";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { studioDb } from "@/lib/prisma";
import { KanbanBoard } from "@/components/dashboard/kanban-board";
import { GalleryProjects } from "@/components/dashboard/gallery-projects";
import { DashboardTabs } from "@/components/dashboard/dashboard-tabs";
import { PortfolioManager } from "@/components/dashboard/portfolio-manager";
import { TestimonialsManager } from "@/components/dashboard/testimonials-manager";
import { HeroEditor } from "@/components/dashboard/hero-editor";
import { AboutEditor } from "@/components/dashboard/about-editor";
import { ContactEditor } from "@/components/dashboard/contact-editor";
import { toDTO } from "@/lib/testimonials";
import { toPortfolioDTO } from "@/lib/portfolio-dto";
import { isGalleryAdmin } from "@/lib/require-session";
import { getSection } from "@/lib/site-content-server";

import { dashboardMetadata } from "@/lib/dashboard-metadata";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ studio?: string }> }) {
  return dashboardMetadata((await searchParams).studio, "Dashboard");
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{
    studio?: string;
    section?: string;
    view?: string;
    project?: string;
    job?: string;
    create?: string;
  }>;
}) {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "";
  const { section, view, studio, project, job, create } = await searchParams;
  if (isPetalHost(host)) {
    const url = new URL("/dashboard", studioOrigin(false, host));
    url.searchParams.set("studio", "petalstories");
    if (section) url.searchParams.set("section", section);
    if (view) url.searchParams.set("view", view);
    if (project) url.searchParams.set("project", project);
    if (job) url.searchParams.set("job", job);
    if (create) url.searchParams.set("create", create);
    redirect(url.href);
  }
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) redirect(studio === "petalstories" ? "/login?studio=petalstories" : "/login");
  const petal = studio === "petalstories";
  const origin = studioOrigin(petal, host);

  const active =
    section &&
    [
      "analytics",
      "portfolio",
      "gallery",
      "studio",
      "notifications",
      "settings",
      "docs",
      "help",
      "store",
      "storage",
      "billing",
      "marketplace",
    ].includes(section)
      ? section
      : "dashboard";
  const portfolioView = view && Object.hasOwn(portfolioTabs, view) ? (view as keyof typeof portfolioTabs) : "home";
  const canManage = isGalleryAdmin(session.user.email);
  return (
    <div data-dashboard className="admin" data-brand={petal ? "petal" : "rose"}>
      <StudioProvider value={petal}>
        <StudioOriginProvider value={origin}>
          <DashboardTabs
            active={active}
            user={session.user.id}
            canManage={canManage}
            view={portfolioView}
            petal={petal}
            name={session.user.name || session.user.email}
            origin={origin}
          />
          <main className="workspace" key={JSON.stringify([active, portfolioView, project, job, create, petal])}>
            {!["portfolio", "studio", "gallery"].includes(active) &&
              (await withStudio(petal, () =>
                ConsoleHome({ section: active, name: session.user.name || session.user.email, petal, canManage }),
              ))}
            {active === "studio" && (
              <>
                {petal && (
                  <a className="console-action mb-4" target="_blank" rel="noreferrer" href={origin + "/admin"}>
                    Prepare client quotation ↗
                  </a>
                )}
                {await withStudio(petal, StudioSection)}
              </>
            )}
            {active === "gallery" &&
              (canManage ? (
                <GalleryProjects
                  initial={{ project, job, create: create === "1" }}
                  user={session.user.id}
                  petal={petal}
                  origin={origin}
                />
              ) : (
                <section className="no-access">
                  <h1>Client galleries</h1>
                  <p>Ask your studio administrator for gallery access to create and share private collections.</p>
                </section>
              ))}

            {active === "portfolio" && (
              <>
                <nav className="portfolio-switch" aria-label="Website sections">
                  {Object.entries(portfolioTabs).map(([key, label]) => (
                    <Link
                      key={key}
                      aria-current={portfolioView === key ? "page" : undefined}
                      href={consoleUrl(petal, "portfolio", { view: key })}
                    >
                      {label}
                    </Link>
                  ))}
                </nav>
                {await withStudio(petal, () => PortfolioSection({ view: portfolioView }))}
              </>
            )}
          </main>
        </StudioOriginProvider>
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

  return <KanbanBoard quotes={quotes} />;
}

async function PortfolioSection({ view }: { view: keyof typeof portfolioTabs }) {
  return (
    <>
      {view === "home" && (await HomeView())}
      {view === "gallery" && (await GalleryView())}
      {view === "testimonials" && (await TestimonialsView())}
      {view === "about" && (await AboutView())}
      {view === "contact" && (await ContactView())}
      {view === "quote" && (
        <>
          <h1>Quote form</h1>
          <QuoteEditor initial={await getSection("quote")} />
        </>
      )}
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
      <h1 className="mb-6 text-xl font-semibold">Portfolio photos</h1>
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
