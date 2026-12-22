"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Preloader from "./Preloader";
import PinGate from "./PinGate";
import PinModal from "./PinModal";
import { usePixoraUI } from "./PixoraRoot";
import type { Gallery, Photo, Selections } from "./lib/types";
import { getAllPhotos, photoKey } from "./lib/gallery";

type Data = Selections & { revision: string; legacy: boolean; gallery: Gallery; download: boolean };
type Context = Data & {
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
    showPreloader = false,
    errorTitle = "Gallery unavailable",
    children,
}: {
    client: string;
    showPreloader?: boolean;
    errorTitle?: string;
    children: React.ReactNode;
}) {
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
            const res = await fetch(
                "/api/galleries/" +
                    encodeURIComponent(client) +
                    (!body && revision.current ? "?since=" + revision.current : ""),
                body
                    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
                    : { cache: "no-store" },
            );
            const result = await res.json();
            if (res.status === 401) {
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
        [client],
    );
    const refresh = useCallback(async () => {
        const id = ++version.current;
        try {
            const result = await api();
            if (result && id === version.current) {
                revision.current = result.revision || "";
                set((prev) => (result.gallery ? result : { ...prev, ...result }));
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
        pending.current = pending.current
            .then(() => save({ action, ids: photos.map(photoKey), add, album }))
            .catch((e) => toast(e.message));
    };
    const value: Context = {
        ...data,
        client,
        isFavorite,
        isHidden,
        choose: (photos) => {
            if (data.legacy) return toast("Ask the photographer to enable private albums.");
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
            data.legacy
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
                toast("Album saved");
            }
        } catch (e) {
            warn((e as Error).message);
        } finally {
            wait(false);
        }
    }
    return (
        <GalleryContext.Provider key={data.revision} value={value}>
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
                    aria-label="My albums"
                    ref={(el) => {
                        if (el && !el.open) el.showModal();
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                    onCancel={() => choose(undefined)}
                >
                    <button className="pin-modal-close" aria-label="Close" onClick={() => choose(undefined)}>
                        ✕
                    </button>
                    <h2>{choice.length ? "Save to album" : "My albums"}</h2>
                    <p>
                        {data.email ||
                            "Verify your email to open your private albums. The photographer can see your selections."}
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
                            <input required name="name" maxLength={80} placeholder="New album name" />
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
                            {busy ? "Please wait…" : data.email ? "Create album" : sent ? "Verify code" : "Email me a code"}
                        </button>
                    </form>
                    {sent && !data.email && <button onClick={() => send(false)}>Change email or resend</button>}
                    {formError && <p role="alert">{formError}</p>}
                </dialog>
            )}
        </GalleryContext.Provider>
    );
}
