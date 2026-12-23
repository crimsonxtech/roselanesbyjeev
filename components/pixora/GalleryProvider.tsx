"use client";
import {readDesign, designStyle} from "@/lib/gallery-design";
import { LogoDefinition } from "./LogoLayer";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePetal } from "@/components/studio-context";
import Preloader from "./Preloader";
import PinGate from "./PinGate";
import PinModal from "./PinModal";
import { usePixoraUI } from "./PixoraRoot";
import type { Gallery, Photo, Selections } from "./lib/types";
import { getAllPhotos, photoKey } from "./lib/gallery";

type Data = Selections & {
    createdAt?: string;
    expiresAt?: string;
    remainingMs?:number;
    renewedAt?: string;
    revision: string;
    legacy: boolean;
    gallery: Gallery;
    download: boolean;
};
type Context = Data & {
    path: (album?: string, filters?: Record<string, string>) => string;
    preview?: "guest" | "client";
    client: string;
    isFavorite: (photo: Photo) => boolean;
    isHidden: (photo: Photo) => boolean;
    toggleFavorite: (photo: Photo) => void;
    getFavorites: (ids?: string[]) => Photo[];
    ensureAuthorized: () => Promise<boolean>;
    update: (action: "favorites" | "hidden" | "album", photos: Photo[], add: boolean, album?: string) => void;
    choose: (photos: Photo[]) => void;
    logout: () => void;
};
const GalleryContext = createContext<Context | null>(null);
export function useGallery() {
    const ctx = useContext(GalleryContext);
    if (!ctx) throw Error("Missing gallery");
    return ctx;
}
export default function GalleryProvider({
    client,
    draft,
    preview,
    designPreview,
    showPreloader = false,
    errorTitle = "Gallery unavailable",
    children,
}: {
    preview?: "guest" | "client";
    client: string;
    draft?: boolean;
    designPreview?:string;
    showPreloader?: boolean;
    errorTitle?: string;
    children: React.ReactNode;
}) {
    const petal = usePetal();
    const studio = petal ? "petalstories" : "roselanesbyjeev";
    const [expired, expire] = useState(false);
    const [data, set] = useState<Data>();
    const [error, setError] = useState("");
    const [locked, lock] = useState(false);
    const [request, ask] = useState<{ resolve: (ok: boolean) => void }>();
    const [choice, choose] = useState<Photo[]>();
    const [formError, warn] = useState("");
    const [sent, send] = useState(false);
    const [busy, wait] = useState(false);
    const { toast } = usePixoraUI();
    const version = useRef(0);
    const revision = useRef("");
    const pending = useRef(Promise.resolve());
    const api = useCallback(
        async (body?: object) => {
            if (preview && draft) {
                const raw = sessionStorage.getItem("gallery-draft:" + studio + ":" + client);
                if (!raw) throw Error("Open this draft from Client galleries.");
                return {
                    revision: "draft",
                    gallery: JSON.parse(raw),
                    legacy: false,
                    download: false,
                    isClient: preview === "client",
                    favorites: [],
                    hidden: [],
                    albums: [],
                };
            }
            const res = await fetch(
                preview
                    ? `/api/dashboard/gallery/${encodeURIComponent(client)}/access?preview=${preview}&studio=${studio}`
                    : "/api/galleries/" +
                          encodeURIComponent(client) +
                          (!body && revision.current ? "?since=" + revision.current : ""),
                body
                    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
                    : { cache: "no-store" },
            );
            const result = await res.json();
            if (res.status === 410) {
                expire(true);
                revision.current = "";
                set(undefined);
                if (body) throw Error("Gallery expired");
                return;
            }
            if (res.ok) expire(false);
            if ((res.status === 403 || res.status === 404) && !body) { revision.current = ""; set(undefined); lock(false); }
            if (res.status === 401 && !preview) {
                revision.current = "";
                lock(true);
                set(undefined);
                choose(undefined);
                ask(undefined);
                send(false);
                if (body) throw Error("Sign in again.");
                return;
            }
            if (!res.ok) throw Error(result.error);
            return result;
        },
        [client, preview, studio, draft],
    );
    const refresh = useCallback(async () => {
        const id = ++version.current;
        try {
            const result = await api();
            if (result && id === version.current) {
                revision.current = result.revision || "";
                set((prev) => (result.gallery ? result : { ...prev, expiresAt:undefined, remainingMs:undefined, ...result }));
                lock(false);
                setError("");
            }
        } catch (e) {
            setError((e as Error).message);
        }
    }, [api]);
    useEffect(() => {
        void refresh();
        const sync = () => {
            if (!document.hidden) void pending.current.then(refresh);
        };
        window.addEventListener("focus", sync);
        const timer = setInterval(sync, 60000);
        return () => {
            clearInterval(timer);
            window.removeEventListener("focus", sync);
        };
    }, [refresh]);
    async function save(body: object) {
        const id = ++version.current;
        const result = await api(body);
        if (result && version.current === id) set((prev) => prev && { ...prev, ...result });
    }
    useEffect(() => {
        if (!data?.expiresAt || preview) return;
        const ms = Date.parse(data.expiresAt) - Date.now();
        if (ms > 2147483647) return;
        const timer = setTimeout(() => void refresh(), Math.max(0, ms) + 100);
        return () => clearTimeout(timer);
    }, [preview, refresh, data]);
    if (expired)
        return (
            <main className="expired-gallery">
                <img
                    alt={petal ? "Petal Stories" : "Roselanes by Jeev"}
                    src={petal ? "/petalstories/logo.svg" : "/pixora/assets/logo.png"}
                />
                <h1>Your gallery has expired.</h1>
                <p>
                    Contact {petal ? "Petal Stories" : "Roselanes by Jeev"} to renew your gallery and enjoy your memories
                    again.
                </p>
                <a href="/#contact">Contact the studio →</a>
            </main>
        );
    const loading = !data && !locked && !error;
    if (!data)
        return (
            <>
                {showPreloader && <Preloader ready={!loading} />}
                {locked ? (
                    <PinGate check={(pin) => api({ action: "login", pin })} onUnlock={refresh} />
                ) : (
                    error && (
                        <div style={{ padding: 80, textAlign: "center" }}>
                            <h2>{errorTitle}</h2>
                            {error}
                        </div>
                    )
                )}
            </>
        );
    const favorites = new Set(data.favorites);
    const hidden = new Set(data.hidden);
    const isFavorite = (p: Photo) => favorites.has(photoKey(p));
    const isHidden = (p: Photo) => hidden.has(photoKey(p));
    const update: Context["update"] = (action, photos, add, album) => {
        if (preview) return toast("Preview only");
        pending.current = pending.current
            .then(() => save({ action, ids: photos.map(photoKey), add, album }))
            .catch((e) => toast(e.message));
    };
    let design = readDesign(data.gallery.design);
    if (preview && designPreview) {
        try { design = readDesign(JSON.parse(designPreview)); } catch { /* Use the saved gallery. */ }
    }
    const value: Context = {
        ...data,
        gallery:preview && designPreview ? {...data.gallery, design} : data.gallery,
        preview,
        path: (album, filters = {}) => {
            const qs = new URLSearchParams(filters);
            if (preview) {
                if (designPreview) qs.set("design", designPreview);
                if (draft) qs.set("draft", "1");
                qs.set("project", client);
                qs.set("studio", studio);
                qs.set("role", filters.role || preview);
                if (album) qs.set("album", album);
                return "/dashboard/preview?" + qs;
            }
            return (
                "/" + encodeURIComponent(client) + (album ? "/" + encodeURIComponent(album) : "") + (qs.size ? "?" + qs : "")
            );
        },
        client,
        isFavorite,
        isHidden,
        choose: (photos) => {
            if (preview) return toast("Preview only");
            if (data.legacy) return toast("Ask the photographer to enable private events.");
            warn("");
            choose(photos);
        },
        logout: async () => {
            await pending.current;
            await api({ action: "logout" });
            location.reload();
        },
        getFavorites: (ids = data.favorites) => {
            const remaining = new Set(ids);
            return getAllPhotos(data.gallery).filter((p) => remaining.delete(photoKey(p)));
        },
        toggleFavorite: (p) => update("favorites", [p], !isFavorite(p)),
        update,
        ensureAuthorized: () =>
            preview
                ? (toast("Preview only"), Promise.resolve(false))
                : data.legacy
                  ? (toast("Ask the photographer to set a download PIN."), Promise.resolve(false))
                  : data.download
                    ? Promise.resolve(true)
                    : new Promise((resolve) => ask({ resolve })),
    };
    async function submit(body: Record<string, unknown>) {
        if (busy) return;
        wait(true);
        warn("");
        try {
            if (body.action === "send") {
                await api(body);
                send(true);
            } else if (body.action === "verify") {
                await api(body);
                await refresh();
                send(false);
            } else {
                await save({ ...body, ids: choice?.map(photoKey) });
                choose(undefined);
                toast("Event saved");
            }
        } catch (e) {
            warn((e as Error).message);
        } finally {
            wait(false);
        }
    }
    return (
        <GalleryContext.Provider key={data.revision} value={value}>
            <div className={design ? "gallery-design" : undefined} data-cover={design?.cover}
                data-theme={design?.palette} style={design ? designStyle(design) : {display:"contents"}}>
            {preview && !data.publicAccess && (
                <a
                    className="preview-switch"
                    href={value.path(undefined, { role: preview === "guest" ? "client" : "guest" })}
                >
                    {preview === "guest" ? "Guest preview · View as client" : "Client preview · View as guest"}
                </a>
            )}
            {data.gallery.watermark?.enabled && <LogoDefinition mark={data.gallery.watermark} />}
            {children}
            {request && (
                <PinModal
                    check={async (pin) => {
                        await api({ action: "download", pin });
                        set((prev) => prev && { ...prev, download: true });
                    }}
                    onFinish={(ok) => {
                        request.resolve(ok);
                        ask(undefined);
                    }}
                />
            )}
            {choice && (
                <dialog
                    className="pin-modal-box personal"
                    aria-label="My events"
                    ref={(el) => {
                        if (el && !el.open) el.showModal();
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                    onCancel={() => choose(undefined)}
                >
                    <button className="pin-modal-close" aria-label="Close" onClick={() => choose(undefined)}>
                        ✕
                    </button>
                    <h2>{choice.length ? "Save to event" : "My events"}</h2>
                    <p>
                        {data.email ||
                            "Verify your email to open your private events. The photographer can see your selections."}
                    </p>
                    {data.email &&
                        data.albums.map((a) =>
                            choice.length ? (
                                <button
                                    disabled={busy}
                                    key={a.id}
                                    onClick={() => submit({ action: "album", album: a.id, add: true })}
                                >
                                    + {a.name} ({a.photos.length})
                                </button>
                            ) : (
                                <a key={a.id} href={"/" + encodeURIComponent(client) + "/favorites?collection=" + a.id}>
                                    {a.name} ({a.photos.length}) →
                                </a>
                            ),
                        )}
                    <form
                        key={data.email || String(sent)}
                        onSubmit={(e) => {
                            e.preventDefault();
                            void submit({
                                action: data.email ? "create" : sent ? "verify" : "send",
                                ...Object.fromEntries(new FormData(e.currentTarget)),
                            });
                        }}
                    >
                        {data.email ? (
                            <input required name="name" maxLength={80} placeholder="New event name" />
                        ) : sent ? (
                            <input
                                name="code"
                                required
                                placeholder="6-digit email code"
                                autoComplete="one-time-code"
                                inputMode="numeric"
                            />
                        ) : (
                            <input required type="email" name="email" placeholder="Email address" />
                        )}
                        <button disabled={busy} className="pin-modal-btn">
                            {busy ? "Please wait…" : data.email ? "Create event" : sent ? "Verify code" : "Email me a code"}
                        </button>
                    </form>
                    {sent && !data.email && <button onClick={() => send(false)}>Change email or resend</button>}
                    {formError && <p role="alert">{formError}</p>}
                </dialog>
            )}
            </div>
        </GalleryContext.Provider>
    );
}
