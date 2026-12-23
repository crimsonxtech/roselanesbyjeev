import Link from "next/link";
import {
  ArrowRight,
  Plus,
  Inbox,
  ImageIcon,
  MessageSquare,
  CalendarCheck,
  Store,
  Blocks,
  CreditCard,
  HardDrive,
  FilePenLine,
  BookOpen,
  FolderOpen,
  Globe,
  LifeBuoy,
} from "lucide-react";
import { studioDb } from "@/lib/prisma";
import { STATUS_COLUMNS } from "@/lib/quote-status";
import { consoleUrl } from "./console-links";
import { FeaturedProjects } from "./project-cards";
import { StudioName } from "./appearance";

const upcoming = {
  store: { title: "Store", icon: Store, description: "Prints, products and client orders will live here." },
  marketplace: {
    title: "Marketplace",
    icon: Blocks,
    description: "Explore designs and integrations here in a future release.",
  },
  storage: {
    title: "Storage",
    icon: HardDrive,
    description: "Storage usage by project and website will appear here.",
  },
  billing: {
    title: "Billing",
    icon: CreditCard,
    description: "Your studio’s plan, invoices and payment details will appear here.",
  },
};
const guides = [
  [
    "Projects",
    "Start a direct gallery or organise your project into events. In Photos & events, open an event to adjust its cover, add tabs and sort photos. Save order to publish a rearrangement.",
    "gallery",
  ],
  [
    "Selecting photos",
    "Click a photo, then Shift-click another to select the range. Use Drag to select to draw a box. Press Esc or × to clear. Switch to Move photos to rearrange your selection.",
    "gallery",
  ],
  [
    "Access and sharing",
    "Open Access & expiry to set PINs or switch to public access. Pausing expiration keeps the gallery open. Use Sharing to prepare the client message.",
    "gallery",
  ],
  [
    "Recovering work",
    "Open Projects for interrupted uploads. Recently deleted lets you restore removed items for five minutes, even after leaving the dashboard.",
    "gallery",
  ],
  [
    "Editing the website",
    "Open Portfolio to edit each section, including the quote form. Check the preview and save your changes.",
    "portfolio",
  ],
  ["Handling enquiries", "Open Studio to review requests, update their status and manage delivery.", "studio"],
];
export async function ConsoleHome({
  section,
  name,
  petal,
  canManage,
}: {
  section: string;
  name: string;
  petal: boolean;
  canManage: boolean;
}) {
  const url = (id: string, params?: Record<string, string>) => consoleUrl(petal, id, params);
  if (Object.hasOwn(upcoming, section)) {
    const { title, icon: Icon, description } = upcoming[section as keyof typeof upcoming];
    return (
      <>
        <h1>{title}</h1>
        <div className="empty-library upcoming">
          <Icon size={32} />
          <h2>Coming soon</h2>
          <p>{description}</p>
          <Link href={url("dashboard")}>Back to dashboard</Link>
        </div>
      </>
    );
  }
  if (section === "docs" || section === "help")
    return (
      <>
        <h1>{section === "docs" ? "Studio guide" : "Help"}</h1>
        <div className="console-card guide">
          {guides.map(([title, copy, id]) => (
            <details key={title} open={section === "docs"}>
              <summary>{title}</summary>
              <p>{copy}</p>
              <Link href={url(id)}>Open {id === "gallery" ? "Projects" : id} →</Link>
            </details>
          ))}
        </div>
      </>
    );
  if (section === "settings")
    return (
      <>
        <h1>Settings</h1>
        <div className="console-card guide">
          <StudioName petal={petal} />
          <h2>{name}</h2>
          <p>
            Use the studio menu to switch workspaces. The light and dark control in the header saves your
            preference on this device.
          </p>
          <Link href={url("portfolio", { view: "contact" })}>Edit studio contact details →</Link>
          <Link href={url("portfolio", { view: "quote" })}>Customise quote form →</Link>
          <Link href={url("gallery")}>Manage project access and expiration →</Link>
        </div>
      </>
    );
  const db = studioDb();
  const [counts, latest, photos, reviews] = await Promise.all([
    db.quote.groupBy({ by: ["status"], _count: { _all: true } }),
    db.quote.findMany({
      select: { id: true, name: true, status: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: section === "notifications" ? 25 : 5,
    }),
    db.portfolioImage.count(),
    db.testimonial.count(),
  ]);
  const count = (id: string) => counts.find((c) => c.status === id)?._count._all || 0;
  const total = counts.reduce((sum, c) => sum + c._count._all, 0);
  const metrics = [
    { label: "New requests", icon: Inbox, n: count("NEW"), link: url("studio") },
    { label: "In production", icon: CalendarCheck, n: count("IN_PROGRESS"), link: url("studio") },
    { label: "Portfolio photos", icon: ImageIcon, n: photos, link: url("portfolio", { view: "gallery" }) },
    { label: "Testimonials", icon: MessageSquare, n: reviews, link: url("portfolio", { view: "testimonials" }) },
  ];
  const feed = (
    <section className="console-card">
      <header>
        <h2>Latest requests</h2>
        <Link href={url("studio")}>
          Studio <ArrowRight size={15} />
        </Link>
      </header>
      {!latest.length && <p className="muted">When visitors request a quote, you’ll see it here.</p>}
      {latest.map((q) => (
        <Link className="feed-entry" key={q.id} href={url("studio")}>
          <span className="avatar">{q.name[0]?.toUpperCase()}</span>
          <span className="truncate">
            <strong>{q.name}</strong>
            <small>
              {q.createdAt.toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "Asia/Kolkata",
              })}
            </small>
          </span>
          <span className="console-badge">
            {STATUS_COLUMNS.find((c) => c.status === q.status)?.label.split(" —")[0]}
          </span>
        </Link>
      ))}
    </section>
  );
  if (section === "notifications")
    return (
      <>
        <h1>Notifications</h1>
        {feed}
      </>
    );
  const analytics = section === "analytics";
  return (
    <div className="console-home">
      <header className="console-intro">
        <div>
          <p className="eyebrow">{petal ? "Petal Stories" : "Roselanes by Jeev"}</p>
          <h1>{analytics ? "Studio analytics" : "Welcome back, " + name.split(" ")[0]}</h1>
        </div>
        {canManage && (
          <Link className="console-action" href={url("gallery", { create: "1" })}>
            <Plus size={18} />
            Create project
          </Link>
        )}
      </header>
      <div className="console-metrics">
        {metrics.map(({ label, icon: Icon, n, link }) => (
          <Link key={label} href={link} className="console-card">
            <i>
              <Icon size={20} />
            </i>
            <span>
              {label}
              <strong>{n.toLocaleString("en-IN")}</strong>
            </span>
            <ArrowRight size={16} />
          </Link>
        ))}
      </div>
      {!analytics && canManage && (
        <section>
          <header className="section-title">
            <h2>Published projects</h2>
            <Link href={url("gallery")}>
              All projects <ArrowRight size={15} />
            </Link>
          </header>
          <FeaturedProjects petal={petal} />
        </section>
      )}
      <div className="overview-split">
        {feed}
        <section className="console-card">
          <header>
            <h2>Request breakdown</h2>
            <span className="muted">{total} total</span>
          </header>
          {STATUS_COLUMNS.map(({ status, label }) => (
            <div className="stage-bar" key={status}>
              <span>{label.split(" —")[0]}</span>
              <progress aria-label={label} value={count(status)} max={total || 1} />
              <b>{count(status)}</b>
            </div>
          ))}
        </section>
      </div>
      {!analytics && (
        <nav className="quick-actions" aria-label="Quick links">
          {[
            { label: "Edit website", href: url("portfolio"), icon: Globe },
            { label: "Quote form", href: url("portfolio", { view: "quote" }), icon: FilePenLine },
            { label: "Projects", href: url("gallery"), icon: FolderOpen },
            { label: "Docs", href: url("docs"), icon: BookOpen },
            { label: "Help", href: url("help"), icon: LifeBuoy },
          ].map(({ label, href, icon: Icon }) => (
            <Link key={label} href={href}>
              <Icon size={17} />
              {label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
