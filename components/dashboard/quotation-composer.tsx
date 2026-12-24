"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, FileText, History, Pencil, Plus, Send, Trash2, X } from "lucide-react";
import {
  ceremonyPackage,
  groups,
  newQuotation,
  standardTerms,
  termSections,
  validateQuotation,
  type Deliverable,
  type QuotationDraft,
} from "@/lib/quotation-draft";
import type { QuotationPreview, QuotationState, SentQuotation } from "@/lib/quotation-history";
import type { QuoteWithRelations } from "./kanban-board";
import { PETAL_HOST } from "@/lib/studios";
import { dashboardFetch } from "./studio";

type Props = {
  quote: QuoteWithRelations;
  petal: boolean;
  onSent: (quote: QuoteWithRelations) => void;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
};
const endpoint = "/api/quote/confirm";
const readUrl = (id: string) => endpoint + "?quoteId=" + encodeURIComponent(id);
const money = (n: number) => "₹" + n.toLocaleString("en-IN");
const when = (date: string) => new Date(date).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

async function call<T>(url: string, body?: object): Promise<T> {
  const response = await dashboardFetch(
    url,
    body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store" },
  );
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Error(result?.error || "Couldn’t load the quotation. Please try again.");
  return result;
}

function EmailView({ html, title }: { html: string; title: string }) {
  return (
    <iframe
      className="qt-email"
      title={title}
      sandbox=""
      srcDoc={html.replace(
        `src="https://${PETAL_HOST}/petalstories/logo-email.png"`,
        'src="/petalstories/logo-email.png"',
      )}
    />
  );
}

function HistoryEntry({ entry, quoteId, position }: { entry: SentQuotation; quoteId: string; position: number }) {
  const [open, setOpen] = useState(false);
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  async function toggle() {
    setOpen(!open);
    if (open || html || !entry.id) return;
    setError("");
    try {
      const copy = await call<{ html: string }>(readUrl(quoteId) + "&messageId=" + encodeURIComponent(entry.id));
      setHtml(copy.html);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <article className="qt-mail-entry">
      <button type="button" aria-expanded={open} onClick={toggle}>
        <span className="qt-mail-icon">
          <Send size={16} />
        </span>
        <span>
          <strong>{entry.subject}</strong>
          <small>
            #{position} · {when(entry.sentAt)}
          </small>
        </span>
        {entry.price != null && <strong>{money(entry.price)}</strong>}
        <ChevronDown size={17} />
      </button>
      {open &&
        (!entry.id ? (
          <p className="qt-note">Sent before email history was enabled. The original email isn’t available.</p>
        ) : (
          <>
            <p className="qt-note">To · {entry.to.join(", ")}</p>
            {error ? (
              <p role="alert">{error}</p>
            ) : html ? (
              <EmailView title="Sent email" html={html} />
            ) : (
              <p role="status">Loading email…</p>
            )}
          </>
        ))}
    </article>
  );
}

function HistoryList({ entries, id }: { entries: SentQuotation[]; id: string }) {
  return (
    <div className="qt-mail-list">
      {entries.length === 0 ? (
        <p className="qt-note">No quotations sent yet. Saved drafts are private.</p>
      ) : (
        entries.map((entry, index) => (
          <HistoryEntry position={entries.length - index} key={entry.id ?? "legacy"} quoteId={id} entry={entry} />
        ))
      )}
    </div>
  );
}

export function PreviousEmails({ id }: { id: string }) {
  const [entries, setEntries] = useState<SentQuotation[]>();
  const [error, setError] = useState("");
  return (
    <details
      className="qt-previous"
      onToggle={(e) => {
        if (!e.currentTarget.open || entries) return;
        setError("");
        call<SentQuotation[]>(readUrl(id) + "&history=1")
          .then(setEntries)
          .catch((e) => setError(e.message));
      }}
    >
      <summary>Email history</summary>
      {entries ? <HistoryList id={id} entries={entries} /> : error || "Loading…"}
    </details>
  );
}

function QuotationAddOns({ items }: { items: QuoteWithRelations["addOns"] }) {
  if (!items.length) return null;
  return (
    <div className="qt-package">
      <strong>
        Add-ons <span>({items.length})</span>
      </strong>
      {items.map((item) => (
        <p key={item.id}>
          <Check size={14} />
          {item.qty} × {item.name}
        </p>
      ))}
    </div>
  );
}

function EmailEditor({
  addOns,
  draft,
  edit,
  petal,
}: {
  addOns: QuoteWithRelations["addOns"];
  draft: QuotationDraft;
  edit: (change: Partial<QuotationDraft>) => void;
  petal: boolean;
}) {
  const defaultTerms = standardTerms(petal);
  const isCeremony =
    petal &&
    draft.deliverables.length === 6 &&
    ceremonyPackage().every((item, i) => {
      const current = draft.deliverables[i];
      return item.group === current.group && item.title === current.title && item.details === current.details;
    });
  function item(index: number, change: Partial<Deliverable>) {
    edit({ deliverables: draft.deliverables.map((d, i) => (i === index ? { ...d, ...change } : d)) });
  }
  return (
    <div className="qt-editor">
      <label>
        Email subject
        <input maxLength={180} value={draft.subject} onChange={(e) => edit({ subject: e.target.value })} />
      </label>
      <label>
        Opening message
        <textarea
          rows={3}
          maxLength={2000}
          value={draft.introduction}
          onChange={(e) => edit({ introduction: e.target.value })}
        />
      </label>
      <div className="quotation-row">
        <h3>Deliverables ({draft.deliverables.length})</h3>
        {petal && (
          <button
            type="button"
            className="console-secondary"
            onClick={() => {
              if (!confirm("Replace the deliverables in this draft? The other fields will stay the same.")) return;
              edit({
                deliverables: isCeremony ? newQuotation(true, null).deliverables : ceremonyPackage(),
              });
            }}
          >
            {isCeremony ? "Use family portraits" : "Use Haldi + Half Saree package"}
          </button>
        )}
      </div>
      {draft.deliverables.map((d, i) => (
        <div className="quotation-item" key={i}>
          <div className="quotation-row">
            <select
              aria-label={"Category " + (i + 1)}
              value={d.group}
              onChange={(e) => item(i, { group: e.target.value as Deliverable["group"] })}
            >
              {groups.map((group) => (
                <option key={group}>{group}</option>
              ))}
            </select>
            <button
              type="button"
              aria-label={"Remove deliverable " + (i + 1)}
              className="icon-btn"
              onClick={() => edit({ deliverables: draft.deliverables.filter((_, j) => i !== j) })}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <input
            aria-label={"Deliverable title " + (i + 1)}
            placeholder="Title"
            value={d.title}
            maxLength={150}
            onChange={(e) => item(i, { title: e.target.value })}
          />
          <textarea
            aria-label={"Deliverable description " + (i + 1)}
            placeholder="What the client will receive"
            rows={2}
            value={d.details}
            maxLength={2000}
            onChange={(e) => item(i, { details: e.target.value })}
          />
        </div>
      ))}
      <button
        type="button"
        disabled={draft.deliverables.length >= 40}
        className="console-secondary"
        onClick={() =>
          edit({ deliverables: [...draft.deliverables, { group: "Photos", title: "", details: "" }] })
        }
      >
        <Plus size={16} />
        Add deliverable
      </button>
      <QuotationAddOns items={addOns} />
      <div className="quotation-row">
        <label htmlFor="quotation-terms">Terms and conditions</label>
        {draft.terms !== defaultTerms && (
          <button
            type="button"
            className="qt-link"
            onClick={() => {
              if (draft.terms.trim() && !confirm("Replace the current terms with the standard terms?")) return;
              edit({ terms: defaultTerms });
            }}
          >
            {draft.terms.trim() ? "Restore standard terms" : "Add standard terms"}
          </button>
        )}
      </div>
      <textarea
        id="quotation-terms"
        rows={draft.terms ? 10 : 2}
        maxLength={12000}
        value={draft.terms}
        placeholder="Separate terms with a blank line"
        onChange={(e) => edit({ terms: e.target.value })}
      />
      <label>
        Closing message
        <textarea
          rows={2}
          maxLength={2000}
          value={draft.closing}
          onChange={(e) => edit({ closing: e.target.value })}
        />
      </label>
    </div>
  );
}

function RequestInfo({
  quote,
  edit,
  remove,
  busy,
}: {
  quote: QuoteWithRelations;
  edit: () => void;
  remove: () => void;
  busy: boolean;
}) {
  return (
    <aside className="qt-info">
      <details open>
        <summary>
          Client request <ChevronDown size={16} />
        </summary>
        <div>
          <p>
            {quote.email}
            {quote.additionalEmail && (
              <>
                <br />
                {quote.additionalEmail}
              </>
            )}
            <br />
            {quote.phone}
          </p>
          <div className="qt-budget">
            <small>Requested budget</small>
            <strong>{quote.budget}</strong>
          </div>
          {quote.events.map((ev) => (
            <div key={ev.id} className="qt-event">
              <strong>
                <CalendarDays size={15} />
                {ev.label}
              </strong>
              <small>{[ev.date, ev.timeOfDay, ev.venue].filter(Boolean).join(" · ")}</small>
              {ev.services.map((s) => (
                <p key={s.id}>
                  {s.qty} × {s.name}
                </p>
              ))}
            </div>
          ))}
          {quote.message && <p className="whitespace-pre-wrap">{quote.message}</p>}
          <div className="quotation-row">
            <button type="button" className="qt-link" disabled={busy} onClick={edit}>
              <Pencil size={14} />
              Edit request
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Delete request"
              title="Delete request"
              disabled={busy}
              onClick={remove}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </details>
    </aside>
  );
}

export function QuotationComposer({ quote, petal, onSent, onClose, onEdit, onDelete }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<QuotationState>();
  const [draft, setDraft] = useState<QuotationDraft>();
  const [history, setHistory] = useState(false);
  const [mode, setMode] = useState<"closed" | "edit" | "preview">("closed");
  const [preview, setPreview] = useState<QuotationPreview>();
  const [busy, setBusy] = useState<"save" | "send" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(state?.draft);
  const recipients = [quote.email, quote.additionalEmail].filter(Boolean).map((x) => x!.trim().toLowerCase());
  const sections = termSections(draft?.terms ?? "");
  const latest = state?.history[0];
  const version = state?.version;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const info = el.querySelector<HTMLDetailsElement>(".qt-info details");
    if (info && window.matchMedia("(max-width: 720px)").matches) info.open = false;
    return () => el.close();
  }, []);
  useEffect(() => {
    let active = true;
    call<QuotationState>(readUrl(quote.id))
      .then((result) => {
        if (active) {
          setState(result);
          setDraft(result.draft);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [quote.id, retry]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  useEffect(() => {
    if (mode !== "preview" || !draft || !version || history) return;
    let active = true;
    const timer = setTimeout(() => {
      call<QuotationPreview>(endpoint, { action: "preview", quoteId: quote.id, version, draft })
        .then((result) => {
          if (active) setPreview(result);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [draft, version, mode, quote.id, history]);

  function leave(next: () => void) {
    if (!busy && (!dirty || confirm("Discard unsaved changes? Save the draft first to keep them."))) next();
  }
  function edit(patch: Partial<QuotationDraft>) {
    if (!draft) return;
    setDraft({ ...draft, ...patch });
    setPreview(undefined);
    setError("");
    setNotice("");
  }
  function show(next: typeof mode) {
    setMode(next);
    setError("");
    setNotice("");
    if (next !== "preview") setPreview(undefined);
    scroll.current?.scrollTo({ top: 0 });
  }
  async function submit(action: "save" | "send") {
    if (!draft || !state || busy) return;
    const sending = action === "send";
    const invalid = validateQuotation(draft, sending ? "send" : "preview");
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const payload = { quoteId: quote.id, version: state.version, draft };
      let review: string | null = null;
      if (sending) {
        const rendered = preview ?? (await call<QuotationPreview>(endpoint, { ...payload, action: "preview" }));
        if (rendered.to.join(",") !== recipients.join(","))
          throw Error("Recipients have changed. Refresh Studio before sending.");
        review = rendered.review;
      }
      const result = await call<QuotationState>(endpoint, { ...payload, action, review });
      setState(result);
      setDraft(result.draft);
      show("closed");
      if (sending) {
        onSent({ ...quote, price: draft.price, confirmationSentAt: new Date(result.history[0].sentAt) });
        setNotice("Quotation sent");
      } else setNotice("Draft saved");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <dialog
      className="qt"
      ref={dialog}
      aria-labelledby="qt-title"
      onCancel={(e) => {
        e.preventDefault();
        leave(onClose);
      }}
    >
      <header className="qt-head">
        <span className="qt-avatar">{quote.name.trim().slice(0, 1).toUpperCase()}</span>
        <div>
          <small>{petal ? "Petal Stories" : "Roselanes by Jeev"} · Awaiting client</small>
          <h2 id="qt-title">{quote.name}</h2>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Close quotation"
          disabled={!!busy}
          onClick={() => leave(onClose)}
        >
          <X size={19} />
        </button>
      </header>
      <div className="qt-layout">
        <RequestInfo quote={quote} busy={!!busy} edit={() => leave(onEdit)} remove={() => leave(onDelete)} />
        <section className="qt-body">
          <div className="qt-tabs">
            <button type="button" aria-pressed={!history} disabled={!!busy} onClick={() => setHistory(false)}>
              <FileText size={17} />
              Quotation
            </button>
            <button
              type="button"
              aria-pressed={history}
              disabled={!!busy || !state}
              onClick={() => setHistory(true)}
            >
              <History size={17} />
              Email history <span>{state?.history.length ?? 0}</span>
            </button>
          </div>
          <div className="qt-scroll" ref={scroll} key={String(history)}>
            {!state || !draft ? (
              error ? (
                <button
                  className="console-secondary"
                  onClick={() => {
                    setError("");
                    setRetry((n) => n + 1);
                  }}
                >
                  Try again
                </button>
              ) : (
                <p role="status">Loading quotation…</p>
              )
            ) : history ? (
              <HistoryList entries={state.history} id={quote.id} />
            ) : (
              <fieldset disabled={!!busy}>
                <div className="qt-price">
                  <label>
                    Quotation amount
                    <span>
                      ₹
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Enter amount"
                        value={draft.price ? draft.price.toLocaleString("en-IN") : ""}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[₹,\s]/g, "");
                          if (/^\d{0,9}$/.test(raw)) edit({ price: Number(raw) });
                          else {
                            edit({ price: 0 });
                            setError("Use whole rupees, up to nine digits.");
                          }
                        }}
                      />
                    </span>
                  </label>
                  {latest && (
                    <div>
                      <small>Last sent{latest.price ? " · " + money(latest.price) : ""}</small>
                      <span>{when(latest.sentAt)}</span>
                    </div>
                  )}
                </div>
                <div className="qt-envelope">
                  <div className="qt-envelope-title">
                    <button
                      type="button"
                      aria-expanded={mode === "preview"}
                      onClick={() => show(mode === "preview" ? "closed" : "preview")}
                    >
                      <ChevronDown size={17} />
                      {mode === "preview" ? "Hide email preview" : "Preview email"}
                    </button>
                    <button
                      type="button"
                      className="qt-link"
                      onClick={() => show(mode === "edit" ? "closed" : "edit")}
                    >
                      {mode === "edit" ? (
                        <>
                          <Check size={15} />
                          Done editing
                        </>
                      ) : (
                        <>
                          <Pencil size={14} />
                          Edit email
                        </>
                      )}
                    </button>
                  </div>
                  <div className="qt-address">
                    <small>To</small>
                    <span>{recipients.join(", ")}</span>
                    {mode !== "edit" && (
                      <>
                        <small>Subject</small>
                        <strong>{draft.subject}</strong>
                      </>
                    )}
                  </div>
                  {mode === "preview" &&
                    (preview ? (
                      <EmailView title="Client email preview" html={preview.html} />
                    ) : (
                      !error && (
                        <p className="qt-note" role="status">
                          Preparing email…
                        </p>
                      )
                    ))}
                  {mode === "edit" && (
                    <EmailEditor addOns={quote.addOns} petal={petal} draft={draft} edit={edit} />
                  )}
                  {mode === "closed" && (
                    <div className="qt-package">
                      <strong>
                        Deliverables <span>({draft.deliverables.length})</span>
                      </strong>
                      {draft.deliverables.map((d, i) => (
                        <p key={i}>
                          <Check size={14} />
                          {d.title || "Untitled item"}
                        </p>
                      ))}
                    </div>
                  )}
                  {mode === "closed" && <QuotationAddOns items={quote.addOns} />}
                </div>
                {mode === "closed" && sections.length > 0 && (
                  <details className="qt-terms">
                    <summary>
                      Terms and conditions ({sections.length})
                      <ChevronDown size={16} />
                    </summary>
                    {sections.map((section, index) => {
                      const [heading, ...lines] = section.split("\n");
                      return (
                        <div key={index}>
                          <strong>{heading}</strong>
                          <p>{lines.join("\n")}</p>
                        </div>
                      );
                    })}
                  </details>
                )}
                {state.suggested && draft.deliverables === state.draft.deliverables && (
                  <p className="qt-note">
                    Suggested Haldi + Half Saree package. Check the deliverables before sending.
                  </p>
                )}
              </fieldset>
            )}
          </div>
          {!history && error && <p role="alert">{error}</p>}
          {!history && draft && state && (
            <footer>
              <small role="status">
                {notice ||
                  (dirty
                    ? "Unsaved changes"
                    : state.savedAt
                      ? "Saved " + when(state.savedAt)
                      : "Studio receives a copy")}
              </small>
              <button
                type="button"
                className="console-secondary"
                disabled={!!busy || (!dirty && !!state.savedAt)}
                onClick={() => submit("save")}
              >
                {busy === "save" ? "Saving…" : "Save draft"}
              </button>
              <button
                type="button"
                className="console-action"
                disabled={!!busy || !draft.price}
                onClick={() => submit("send")}
              >
                <Send size={16} />
                {busy === "send" ? "Sending…" : latest ? "Send again" : "Send quotation"}
              </button>
            </footer>
          )}
        </section>
      </div>
    </dialog>
  );
}
