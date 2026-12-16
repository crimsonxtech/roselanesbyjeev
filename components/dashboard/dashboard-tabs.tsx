"use client";
import Link, { useLinkStatus } from "next/link";
import { useRef, useState } from "react";
import {
  ArrowUpRight,
  BookImage,
  ChevronsUpDown,
  ContactRound,
  GalleryHorizontalEnd,
  House,
  Inbox,
  LogOut,
  Menu,
  MessagesSquare,
  UserRound,
  X,
  LoaderCircle,
  ChevronRight,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Appearance, StudioName } from "./appearance";

const sections = [
  { id: "studio", label: "Requests", icon: Inbox },
  { id: "gallery", label: "Client galleries", icon: BookImage },
  { id: "home", label: "Home page", icon: House },
  { id: "photos", label: "Portfolio photos", icon: GalleryHorizontalEnd },
  { id: "testimonials", label: "Testimonials", icon: MessagesSquare },
  { id: "about", label: "About", icon: UserRound },
  { id: "contact", label: "Contact", icon: ContactRound },
];
function url(id: string, petal: boolean) {
  const query = new URLSearchParams();
  if (id === "gallery") query.set("section", "gallery");
  else if (id !== "studio") {
    query.set("section", "portfolio");
    query.set("view", id === "photos" ? "gallery" : id);
  }
  if (petal) query.set("studio", "petalstories");
  return "/dashboard" + (query.size ? "?" + query : "");
}
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <LoaderCircle className="animate-spin ml-auto" size={16} /> : null;
}

export function DashboardTabs({
  active,
  view,
  petal,
  origin,
  name,
}: {
  active: string;
  view: string;
  petal: boolean;
  origin: string;
  name: string;
}) {
  const id = active === "portfolio" ? (view === "gallery" ? "photos" : view) : active;
  const title = sections.find((item) => item.id === id)?.label;
  const drawer = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState(false);
  async function signOut() {
    try {
      const result = await authClient.signOut();
      if (result.error) throw Error();
      location.assign(petal ? "/login?studio=petalstories" : "/login");
    } catch {
      setError(true);
    }
  }
  function links(start: number, end?: number) {
    return sections.slice(start, end).map(({ id: key, label, icon: Icon }) => (
      <Link
        key={key}
        href={url(key, petal)}
        aria-current={key === id ? "page" : undefined}
        onClick={() => drawer.current?.close()}
      >
        <Icon size={18} />
        {label}
        <Pending />
      </Link>
    ));
  }
  const navigation = (
    <>
      <div className="sidebar-head">
        <StudioName petal={petal} />
        <button
          className="icon-btn mobile-nav-toggle"
          aria-label="Close menu"
          onClick={() => drawer.current?.close()}
        >
          <X size={18} />
        </button>
      </div>
      <div className="studio-select">
        <ChevronsUpDown size={17} />
        <select
          aria-label="Switch studio"
          value={petal ? "petal" : "rose"}
          onChange={(e) => location.assign(url(id, e.target.value === "petal"))}
        >
          <option value="rose">Roselanes by Jeev</option>
          <option value="petal">Petal Stories</option>
        </select>
      </div>
      <nav aria-label="Dashboard">
        <p className="eyebrow">Workspace</p>
        {links(0, 2)}
        <p className="eyebrow">Website</p>
        {links(2)}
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
  return (
    <>
      <aside className="side desktop-side">{navigation}</aside>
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
        <div className="crumbs">
          <span>{petal ? "Petal Stories" : "Roselanes"}</span>
          <ChevronRight size={14} />
          <strong>{title}</strong>
        </div>
        <a className="view-site" target="_blank" rel="noreferrer" href={origin} aria-label="View website">
          <span>View website</span>
          <ArrowUpRight size={16} />
        </a>
        <Appearance />
      </header>
    </>
  );
}
