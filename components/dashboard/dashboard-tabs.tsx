"use client";
import Link, { useLinkStatus } from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowUpRight,
  ChevronsUpDown,
  LogOut,
  Menu,
  X,
  LoaderCircle,
  ChevronRight,
  Layers,
  LayoutDashboard,
  ChartNoAxesCombined,
  FolderOpen,
  PanelsTopLeft,
  Inbox,
  Store,
  Blocks,
  HardDrive,
  CreditCard,
  BookOpen,
  Settings,
  Bell,
  LifeBuoy,
  PanelLeft,
  Search,
  CloudUpload,
  Plus,
  FilePenLine,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Appearance } from "./appearance";
import { consoleUrl, portfolioTabs } from "./console-links";
import { useGalleryJobs } from "./use-gallery-jobs";
import type { GalleryJobs } from "./gallery-jobs";

const sections = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "analytics", label: "Analytics", icon: ChartNoAxesCombined },
  { id: "gallery", label: "Projects", icon: FolderOpen, group: "Work" },
  { id: "portfolio", label: "Portfolio", icon: PanelsTopLeft },
  { id: "studio", label: "Studio", icon: Inbox },
  { id: "store", label: "Store", icon: Store },
  { id: "marketplace", label: "Marketplace", icon: Blocks, group: "Explore" },
  { id: "storage", label: "Storage", icon: HardDrive, group: "Infrastructure" },
  { id: "billing", label: "Billing", icon: CreditCard },
  { id: "docs", label: "Docs", icon: BookOpen, group: "Account" },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "help", label: "Help", icon: LifeBuoy },
];
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <LoaderCircle className="animate-spin ml-auto" size={16} /> : null;
}
function Transfers({ user, petal }: { user: string; petal: boolean }) {
  const store = useGalleryJobs(user, petal);
  return store && <Queue store={store} />;
}
function Queue({ store }: { store: GalleryJobs }) {
  useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const popup = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="icon-btn queue-trigger"
        title="Uploads and drafts"
        aria-label="Uploads and drafts"
        onClick={() => popup.current?.showModal()}
      >
        <CloudUpload size={19} />
        {!!store.jobs.length && <b>{store.jobs.length}</b>}
      </button>
      <dialog className="console-dialog" ref={popup}>
        <header>
          <strong>Uploads and drafts</strong>
          <button className="icon-btn" aria-label="Close uploads" onClick={() => popup.current?.close()}>
            <X size={18} />
          </button>
        </header>
        {!store.jobs.length && <p>No drafts or uploads on this device.</p>}
        {store.jobs.map((job) => {
          const files = job.albums.flatMap((a) => a.photos),
            ready = files.filter((p) => p.result).length + (job.saved || 0),
            total = files.length + (job.saved || 0);
          return (
            <Link
              key={job.id}
              href={consoleUrl(store.petal, "gallery", { job: job.id })}
              onClick={() => popup.current?.close()}
            >
              <span className="w-full truncate">
                {job.name || "Untitled project"} ·{" "}
                {job.running ? "Uploading" : job.error ? "Needs attention" : "Draft"} · {ready}/{total}
                <progress max={total || 1} value={ready} />
              </span>
              <ChevronRight size={16} />
            </Link>
          );
        })}
        <Link href={consoleUrl(store.petal, "gallery")} onClick={() => popup.current?.close()}>
          All projects <ChevronRight size={17} />
        </Link>
      </dialog>
    </>
  );
}

export function DashboardTabs({
  active,
  view,
  petal,
  origin,
  name,
  user,
  canManage,
}: {
  active: string;
  view: string;
  petal: boolean;
  origin: string;
  name: string;
  user: string;
  canManage: boolean;
}) {
  const drawer = useRef<HTMLDialogElement>(null),
    search = useRef<HTMLDialogElement>(null);
  const [term, type] = useState(""),
    [error, setError] = useState(false),
    [mini, collapse] = useState(false);
  const title = sections.find((s) => s.id === active)?.label;
  useEffect(() => {
    try {
      collapse(localStorage.getItem("console-mini") === "yes");
    } catch {}
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        search.current?.showModal();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  async function signOut() {
    try {
      const result = await authClient.signOut();
      if (result.error) throw Error();
      location.assign(petal ? "/login?studio=petalstories" : "/login");
    } catch {
      setError(true);
    }
  }
  const navigation = (
    <>
      <div className="sidebar-head">
        <Link
          href={consoleUrl(petal, "dashboard")}
          aria-label="Pixtack dashboard"
          className="console-wordmark"
          onClick={() => drawer.current?.close()}
        >
          <i>
            <Layers size={22} />
          </i>
          <span>Pixtack</span>
        </Link>
        <button
          className="icon-btn mobile-nav-toggle"
          aria-label="Close menu"
          onClick={() => drawer.current?.close()}
        >
          <X size={18} />
        </button>
      </div>
      <div className="studio-select">
        <ChevronsUpDown size={16} />
        <select
          aria-label="Switch studio"
          title="Switch studio"
          value={petal ? "petal" : "rose"}
          onChange={(e) =>
            location.assign(consoleUrl(e.target.value === "petal", active, active === "portfolio" ? { view } : {}))
          }
        >
          <option value="rose">Roselanes by Jeev</option>
          <option value="petal">Petal Stories</option>
        </select>
      </div>
      <nav aria-label="Dashboard">
        {sections.map(({ id, label, icon: Icon, group }) => (
          <div key={id}>
            {group && <p className="eyebrow">{group}</p>}
            <Link
              href={consoleUrl(petal, id)}
              prefetch={false}
              title={label}
              aria-label={label}
              aria-current={id === active ? "page" : undefined}
              onClick={() => drawer.current?.close()}
            >
              <Icon size={17} />
              <span>{label}</span>
              <Pending />
            </Link>
          </div>
        ))}
      </nav>
      <div className="admin-profile">
        <span className="avatar">{name[0]?.toUpperCase()}</span>
        <span className="min-w-0">
          <strong className="block truncate">{name}</strong>
          <small>Studio account</small>
        </span>
        <button className="icon-btn ml-auto" aria-label="Sign out" title="Sign out" onClick={signOut}>
          <LogOut size={17} />
        </button>
      </div>
      {error && <p role="alert">Couldn’t sign out. Try again.</p>}
    </>
  );
  const results = [
    ...(canManage
      ? [{ label: "Create project", icon: Plus, href: consoleUrl(petal, "gallery", { create: "1" }) }]
      : []),
    ...sections.map((s) => ({ ...s, href: consoleUrl(petal, s.id) })),
    ...Object.entries(portfolioTabs).map(([view, name]) => ({
      label: "Edit website · " + name,
      icon: FilePenLine,
      href: consoleUrl(petal, "portfolio", { view }),
    })),
  ].filter((s) => s.label.toLowerCase().includes(term.toLowerCase().trim()));
  return (
    <>
      <aside className="side desktop-side" data-mini={mini}>
        {navigation}
      </aside>
      <dialog
        aria-label="Studio navigation"
        ref={drawer}
        className="side drawer"
        onClick={(e) => {
          if (e.clientX > e.currentTarget.getBoundingClientRect().right) drawer.current?.close();
        }}
      >
        {navigation}
      </dialog>
      <header className="studio-bar">
        <button
          className="icon-btn mobile-nav-toggle"
          aria-label="Open menu"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu size={20} />
        </button>
        <button
          className="icon-btn collapse-toggle"
          aria-label={mini ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => {
            collapse(!mini);
            try {
              localStorage.setItem("console-mini", mini ? "no" : "yes");
            } catch {}
          }}
        >
          <PanelLeft size={18} />
        </button>
        <div className="crumbs">
          <span>{petal ? "Petal Stories" : "Roselanes"}</span>
          <ChevronRight size={14} />
          <strong>{title}</strong>
        </div>
        <button
          className="console-search"
          aria-label="Search dashboard"
          onClick={() => search.current?.showModal()}
        >
          <Search size={17} />
          <span>Find a page</span>
          <kbd>Ctrl K</kbd>
        </button>
        <a className="view-site" target="_blank" rel="noreferrer" href={origin} aria-label="View website">
          <span>View site</span>
          <ArrowUpRight size={16} />
        </a>
        {canManage && <Transfers key={String(petal)} user={user} petal={petal} />}
        <Link className="icon-btn" href={consoleUrl(petal, "notifications")} aria-label="Notifications">
          <Bell size={18} />
        </Link>
        <Appearance />
      </header>
      <dialog className="console-dialog" aria-label="Find a page" ref={search} onClose={() => type("")}>
        <header>
          <Search size={18} />
          <input
            autoFocus
            type="search"
            aria-label="Search pages"
            placeholder="Find a page or action"
            value={term}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") search.current?.querySelector("a")?.click();
            }}
          />
          <button className="icon-btn" aria-label="Close search" onClick={() => search.current?.close()}>
            <X size={18} />
          </button>
        </header>
        {results.map(({ href, icon: Icon, label }) => (
          <Link key={href} prefetch={false} href={href} onClick={() => search.current?.close()}>
            <Icon size={17} />
            {label}
          </Link>
        ))}
        {!results.length && <p>No matching pages.</p>}
      </dialog>
    </>
  );
}
