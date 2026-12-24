"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, Pencil, Plus, Send, Trash2, X } from "lucide-react";
import {
  ceremonyPackage,
  groups,
  newQuotation,
  validateQuotation,
  type Deliverable,
  type QuotationDraft,
} from "@/lib/quotation-draft";
import type { QuoteWithRelations } from "./kanban-board";
import { PETAL_HOST } from "@/lib/studios";
import { dashboardFetch } from "./studio";

type Props = {
  previewOnOpen: boolean;
  quote: QuoteWithRelations;
  petal: boolean;
  onSent: (quote: QuoteWithRelations) => void;
};
type Preview = { review: string | null; html: string; subject: string; to: string[] };
type Saved = { suggested: boolean; draft: QuotationDraft; lastSent: string | null; previous: boolean };
const endpoint = "/api/quote/confirm";
const money = (n: number) => "₹" + n.toLocaleString("en-IN");
const when = (date: string | Date) =>
  new Date(date).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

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

function loadPreview(quoteId: string, draft: QuotationDraft) {
  return call<Preview>(endpoint, { action: "preview", quoteId, draft });
}

export function QuotationComposer({ quote, petal, onSent, previewOnOpen }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const deliverablesHeading = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState<QuotationDraft>();
  const [saved, setSaved] = useState<Saved>();
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const isCeremony =
    petal &&
    draft?.deliverables.length === 6 &&
    ceremonyPackage().every((item, i) => {
      const current = draft.deliverables[i];
      return item.group === current.group && item.title === current.title && item.details === current.details;
    });
  const alreadySent = !!quote.confirmationSentAt || quote.price != null;
  function edit(change: Partial<QuotationDraft>) {
    if (!draft) return;
    setError("");
    setPreview(undefined);
    setDraft({ ...draft, ...change });
  }
  function item(index: number, patch: Partial<Deliverable>) {
    edit({ deliverables: draft?.deliverables.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)) });
  }
  const open = useCallback(
    async (showPreview: boolean) => {
      if (dialog.current?.open) return;
      setBusy(true);
      setError("");
      setSuccess(false);
      setPreview(undefined);
      setDraft(undefined);
      setSaved(undefined);
      dialog.current?.showModal();
      try {
        const result = await call<Saved>(endpoint + "?quoteId=" + encodeURIComponent(quote.id));
        try {
          if (showPreview) setPreview(await loadPreview(quote.id, result.draft));
        } finally {
          setDraft(result.draft);
          setSaved(result);
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [quote.id],
  );
  const initiallyPreview = useRef(previewOnOpen);
  useEffect(() => {
    if (initiallyPreview.current) {
      initiallyPreview.current = false;
      void open(true);
    }
  }, [open]);
  function showEditor(atDeliverables = false) {
    setPreview(undefined);
    setError("");
    if (atDeliverables) {
      requestAnimationFrame(() => {
        deliverablesHeading.current?.focus({ preventScroll: true });
        deliverablesHeading.current?.scrollIntoView({ block: "start" });
      });
    }
  }
  function close() {
    if (busy) return;
    if (
      JSON.stringify(saved?.draft) !== JSON.stringify(draft) &&
      !confirm("Discard your unsent quotation changes?")
    )
      return;
    dialog.current?.close();
  }
  async function reviewOrSend() {
    if (!draft || busy) return;
    const invalid = validateQuotation(draft, preview ? "send" : "preview");
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        setPreview(await loadPreview(quote.id, draft));
      } else {
        const result = await call<{ sentAt: string; price: number }>(endpoint, {
          action: "send",
          review: preview.review,
          quoteId: quote.id,
          draft,
        });
        dialog.current?.close();
        onSent({ ...quote, price: result.price, confirmationSentAt: new Date(result.sentAt) });
        setSuccess(true);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="quotation-entry">
        <div role="status">
          <strong>{success ? "Quotation sent" : alreadySent ? "Client quotation" : "Prepare a quotation"}</strong>
          <p>
            {quote.price != null && money(quote.price) + " · "}
            {quote.confirmationSentAt
              ? "Sent " + when(quote.confirmationSentAt)
              : "Ready to review before sending"}
          </p>
        </div>
        <div className="quotation-row">
          <button type="button" className="console-secondary" onClick={() => open(false)}>
            <Pencil size={15} /> Edit quotation
          </button>
          <button type="button" className="console-action" onClick={() => open(true)}>
            <Eye size={16} /> Preview email
          </button>
        </div>
      </div>
      <dialog
        className="quotation-composer"
        ref={dialog}
        aria-labelledby="quotation-heading"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <header>
          <div>
            <small>
              {petal ? "Petal Stories" : "Roselanes by Jeev"} · {quote.name}
            </small>
            <h2 id="quotation-heading">{preview ? "Email preview" : draft ? "Edit quotation" : "Quotation"}</h2>
          </div>
          <button type="button" className="icon-btn" disabled={busy} aria-label="Close quotation" onClick={close}>
            <X size={18} />
          </button>
        </header>
        {preview ? (
          <div className="quotation-preview">
            <div>
              <p>To · {preview.to.join(", ")}</p>
              <strong>{preview.subject}</strong>
              <p className="quote-hint">
                <button
                  type="button"
                  disabled={busy}
                  className="quotation-edit-items"
                  onClick={() => showEditor(true)}
                >
                  Edit {draft?.deliverables.length}{" "}
                  {draft?.deliverables.length === 1 ? "deliverable" : "deliverables"}
                </button>
                {saved?.suggested &&
                  draft?.deliverables === saved.draft.deliverables &&
                  " · Suggested Haldi + Half Saree package"}
                {!preview.review && " · Edit the quotation to add the amount before sending."}
              </p>
            </div>
            <iframe
              title="Client email"
              sandbox=""
              srcDoc={preview.html.replace(
                `src="https://${PETAL_HOST}/petalstories/logo-email.png"`,
                'src="/petalstories/logo-email.png"',
              )}
            />
          </div>
        ) : draft && saved ? (
          <div className="quotation-scroll">
            <fieldset disabled={busy}>
              <p className="quote-hint">
                {saved.suggested && draft.deliverables === saved.draft.deliverables
                  ? "Suggested Haldi + Half Saree package. Please check all six deliverables and the amount."
                  : saved.previous
                    ? "Based on the quotation sent " + when(saved.lastSent!) + "."
                    : saved.lastSent
                      ? "The earlier email wasn’t saved. Check the amount and package before sending."
                      : "Your client’s requested budget is " + quote.budget + "."}{" "}
                Each send is a standalone quotation.
              </p>
              <div className="quotation-fields">
                <label>
                  Quoted amount (₹)
                  <input
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={draft.price || ""}
                    placeholder="Enter amount"
                    onChange={(e) => edit({ price: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Email subject
                  <input
                    maxLength={180}
                    value={draft.subject}
                    onChange={(e) => edit({ subject: e.target.value })}
                  />
                </label>
              </div>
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
                <h3 tabIndex={-1} ref={deliverablesHeading}>
                  Deliverables ({draft.deliverables.length})
                </h3>
                {petal && (
                  <button
                    type="button"
                    className="console-secondary"
                    onClick={() => {
                      if (!confirm("Replace the deliverables in this draft? The other fields will stay the same."))
                        return;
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
              <label>
                Terms and conditions (optional)
                <textarea
                  rows={draft.terms ? 6 : 2}
                  maxLength={12000}
                  value={draft.terms}
                  placeholder="Separate terms with a blank line"
                  onChange={(e) => edit({ terms: e.target.value })}
                />
              </label>
              <label>
                Closing message
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={draft.closing}
                  onChange={(e) => edit({ closing: e.target.value })}
                />
              </label>
            </fieldset>
          </div>
        ) : busy ? (
          <p role="status" className="p-5">
            Opening quotation…
          </p>
        ) : null}
        {error && <p role="alert">{error}</p>}
        {draft && (
          <footer>
            {preview ? (
              <button type="button" className="console-secondary" disabled={busy} onClick={() => showEditor()}>
                <Pencil size={15} />
                Edit quotation
              </button>
            ) : (
              <span>The studio will receive a copy</span>
            )}
            <button
              type="button"
              className="console-action"
              disabled={busy || (!!preview && !preview.review)}
              onClick={reviewOrSend}
            >
              {preview ? (
                <>
                  <Send size={16} />
                  {busy ? "Sending…" : "Send quotation"}
                </>
              ) : (
                <>
                  <Eye size={16} />
                  {busy ? "Preparing…" : "Preview email"}
                </>
              )}
            </button>
          </footer>
        )}
      </dialog>
    </>
  );
}
