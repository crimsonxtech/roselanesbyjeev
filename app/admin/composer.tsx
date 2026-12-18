"use client";
import { useState, useRef } from "react";
import { Plus, Trash2, Send, LogOut, Eye, PenLine, Check } from "lucide-react";
import { Appearance } from "@/components/dashboard/appearance";
import { PetalLogo } from "./petal-logo";
import { authClient } from "@/lib/auth-client";
import { groups, inbox, letter, rupees, validate, type Quote, type Group, type Sent } from "./quotation";
import { sendQuote } from "./send";

export function Composer({ initial, history }: { initial: Quote; history: Sent[] }) {
  const [records, setRecords] = useState(history);
  const [selected, select] = useState(history[0]?.id ?? "");
  const previous = records.find((x) => x.id === selected);
  const [quote, set] = useState(previous?.quote ?? initial);
  const [locked, lock] = useState(!!previous);
  const [review, show] = useState(false);
  const [confirmed, confirmSend] = useState(false);
  const [busy, wait] = useState(false);
  const [notice, tell] = useState("");
  const [error, fail] = useState("");
  const draft = useRef("");
  const revision = (previous?.revision ?? 0) + (locked ? 0 : 1);
  const dirty = !locked && JSON.stringify(quote) !== JSON.stringify(previous?.quote ?? initial);
  function open(item?: Sent) {
    if (dirty && !confirm("Discard unsent changes?")) return;
    select(item?.id ?? "");
    set(item?.quote ?? { ...initial, name: "", event: "", email: "" });
    draft.current = "";
    lock(!!item);
    show(false);
    tell("");
    fail("");
  }
  function change(group: Group, items: Quote[Group]) {
    set({ ...quote, [group]: items });
  }
  function top() {
    window.scrollTo(0, 0);
  }
  async function deliver() {
    if (busy || locked || !review || !confirmed) return;
    wait(true);
    fail("");
    try {
      draft.current ||= crypto.randomUUID();
      const result = await sendQuote(selected || draft.current, revision, quote, true);
      if (!("saved" in result)) {
        fail(result.error);
        return;
      }
      const saved = result.saved;
      setRecords([saved, ...records.filter((x) => x.id !== saved.id)]);
      select(saved.id);
      lock(true);
      show(false);
      tell("Both emails accepted for delivery. You can revise this quotation at any time.");
      top();
    } catch {
      fail("Send status unknown. Check Resend before trying again.");
    } finally {
      wait(false);
    }
  }
  return (
    <main data-dashboard data-brand="petal" className="quotes">
      <header>
        <PetalLogo />
        <Appearance />
        <button
          disabled={busy}
          aria-label="Sign out"
          onClick={async () => {
            if (dirty && !confirm("Discard unsent changes?")) return;
            await authClient.signOut();
            location.reload();
          }}
        >
          <LogOut size={17} />
        </button>
      </header>
      <div className="q-wrap">
        <div className="q-lead">
          <div>
            <span className="eyebrow">Studio desk</span>
            <h1>Quotations</h1>
          </div>
          <button disabled={busy} onClick={() => open()}>
            <Plus size={16} />
            New quote
          </button>
        </div>
        {records.length > 0 && (
          <select
            aria-label="Open sent quotation"
            disabled={busy}
            value={selected}
            onChange={(e) => open(records.find((x) => x.id === e.target.value))}
          >
            <option value="" disabled>
              New quotation
            </option>
            {records.map((r) => (
              <option key={r.id} value={r.id}>
                {r.quote.name} · {r.quote.event} · {rupees(r.quote.budget)} · v{r.revision} ·{" "}
                {new Date(r.date).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
              </option>
            ))}
          </select>
        )}
        {notice && (
          <p role="status">
            <Check size={18} />
            {notice}
          </p>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const msg = validate(quote);
            fail(msg);
            if (!msg) {
              confirmSend(false);
              show(true);
              top();
            }
          }}
        >
          <div className="q-grid">
            <div>
              {review || locked ? (
                <iframe sandbox="" title="Client email preview" srcDoc={letter(quote, revision, true)} />
              ) : (
                <>
                  <section>
                    <h2>Client & event</h2>
                    <label>
                      Client name
                      <input
                        required
                        maxLength={200}
                        value={quote.name}
                        onChange={(e) => set({ ...quote, name: e.target.value })}
                      />
                    </label>
                    <label>
                      Client email
                      <input
                        required
                        type="email"
                        placeholder="Enter the recipient’s address"
                        value={quote.email}
                        onChange={(e) => set({ ...quote, email: e.target.value.trim() })}
                      />
                    </label>
                    <label>
                      Event type
                      <input
                        required
                        maxLength={200}
                        value={quote.event}
                        onChange={(e) => set({ ...quote, event: e.target.value })}
                      />
                    </label>
                    <label>
                      Budget (₹)
                      <input
                        type="number"
                        required
                        min={1}
                        max={999999999}
                        value={quote.budget || ""}
                        onChange={(e) => set({ ...quote, budget: Number(e.target.value) })}
                      />
                    </label>
                  </section>
                  {groups.map((group) => (
                    <section key={group}>
                      <h2>{group}</h2>
                      {quote[group].map((item, i) => {
                        function edit(field: "title" | "detail", value: string) {
                          change(
                            group,
                            quote[group].map((x, n) => (n === i ? { ...x, [field]: value } : x)),
                          );
                        }
                        return (
                          <div key={i} className="q-item">
                            <div>
                              <input
                                aria-label={group + " " + (i + 1)}
                                required
                                maxLength={200}
                                placeholder="Item title"
                                value={item.title}
                                onChange={(e) => edit("title", e.target.value)}
                              />
                              <button
                                type="button"
                                aria-label={"Remove " + item.title}
                                onClick={() =>
                                  change(
                                    group,
                                    quote[group].filter((_, n) => n !== i),
                                  )
                                }
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                            {group !== "Requirements" && (
                              <textarea
                                aria-label={"Details for " + item.title}
                                maxLength={4000}
                                rows={4}
                                value={item.detail}
                                onChange={(e) => edit("detail", e.target.value)}
                              />
                            )}
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => change(group, [...quote[group], { title: "", detail: "" }])}
                      >
                        <Plus size={16} />
                        Add item
                      </button>
                    </section>
                  ))}
                </>
              )}
            </div>
            <aside>
              <span className="eyebrow">
                {locked ? "Sent" : review ? "Review before sending" : "Draft"} · V{revision}
              </span>
              <h2>{rupees(quote.budget)}</h2>
              <p>Client</p>
              <strong>{quote.email || "Email required"}</strong>
              <p>Studio copy</p>
              <strong>{inbox}</strong>
              {locked ? (
                <button
                  type="button"
                  className="q-primary"
                  onClick={() => {
                    lock(false);
                    tell("");
                    top();
                  }}
                >
                  <PenLine size={16} />
                  Edit & revise
                </button>
              ) : review ? (
                <>
                  <label className="q-confirm">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={confirmed}
                      onChange={(e) => confirmSend(e.target.checked)}
                    />
                    I’ve checked the quote and both email addresses.
                  </label>
                  <button type="button" disabled={busy || !confirmed} className="q-primary" onClick={deliver}>
                    <Send size={16} />
                    {busy ? "Sending…" : revision > 1 ? "Confirm & send revision" : "Confirm & send both"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      show(false);
                      fail("");
                      top();
                    }}
                  >
                    Back to editing
                  </button>
                </>
              ) : (
                <>
                  <button type="submit" className="q-primary" disabled={!!previous && !dirty}>
                    <Eye size={17} />
                    Review email
                  </button>
                  <p>Changes are saved when sent.</p>
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </aside>
          </div>
        </form>
      </div>
    </main>
  );
}
