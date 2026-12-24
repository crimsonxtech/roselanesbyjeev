"use client";
import { dashboardFetch } from "./studio";

import {
  Eye,
  Inbox,
  CalendarCheck,
  Camera,
  Search,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Mail,
  Clock3,
  Send,
  CheckCheck,
  CircleX,
  ArrowRight,
} from "lucide-react";
import { Landscape } from "./landscape";
import * as React from "react";
import {
  DndContext,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { Prisma, QuoteStatus } from "@/generated/prisma/client";
import { STATUS_COLUMNS, isEmailPending } from "@/lib/quote-status";
import { QuoteDetailModal } from "./quote-detail-modal";

export type QuoteWithRelations = Prisma.QuoteGetPayload<{
  include: { events: { include: { services: true } }; addOns: true };
}>;

const icons = {
  NEW: Inbox,
  ACCEPTED: Send,
  REJECTED: CircleX,
  CONFIRMED: CalendarCheck,
  FINISHED: CheckCheck,
  WAITLISTED: Clock3,
  IN_PROGRESS: Camera,
};
const counts = [
  { label: "New requests", key: "NEW", icon: Inbox },
  { label: "Confirmed", key: "CONFIRMED", icon: CalendarCheck },
  { label: "In progress", key: "IN_PROGRESS", icon: Camera },
] as const;
type Move = (id: string, status: QuoteStatus) => void;

export function KanbanBoard({ quotes: initialQuotes }: { quotes: QuoteWithRelations[] }) {
  const [quotes, setQuotes] = React.useState(initialQuotes);
  const [selected, setSelected] = React.useState<{ quote: QuoteWithRelations; preview: boolean } | null>(null);
  function openRequest(quote: QuoteWithRelations, preview = false) {
    setSelected({ quote, preview });
  }
  const [pendingId, setPendingId] = React.useState<string | null>(null);

  const [search, setSearch] = React.useState("");
  const [list, setList] = React.useState(false);
  const [error, setError] = React.useState("");
  const track = React.useRef<HTMLDivElement>(null);
  const query = search.trim().toLowerCase();
  const matches = React.useMemo(
    () =>
      quotes.filter((q) =>
        [q.name, q.email, q.phone, ...q.events.map((e) => e.label)].join(" ").toLowerCase().includes(query),
      ),
    [quotes, query],
  );
  const events = quotes
    .filter((q) => q.status === "IN_PROGRESS" || q.status === "FINISHED")
    .flatMap((q) => q.events);
  const delivered = events.filter((e) => e.productionStage === "DELIVERED").length;
  const percent = events.length ? Math.round((100 * delivered) / events.length) : 0;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const byStatus = React.useMemo(() => {
    const map = new Map<string, QuoteWithRelations[]>();
    for (const col of STATUS_COLUMNS) map.set(col.status, []);
    for (const q of matches) map.get(q.status)?.push(q);
    return map;
  }, [matches]);

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;

    const quoteId = active.id as string;
    const newStatus = over.id as QuoteStatus;
    void move(quoteId, newStatus);
  }

  async function move(quoteId: string, newStatus: QuoteStatus) {
    if (pendingId) return;
    setError("");
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote || quote.status === newStatus) return;

    const prevStatus = quote.status;

    setQuotes((prev) => prev.map((q) => (q.id === quoteId ? { ...q, status: newStatus } : q)));
    setPendingId(quoteId);

    try {
      const res = await dashboardFetch(`/api/dashboard/quotes/${quoteId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error("Request failed");
    } catch {
      setError("Couldn’t move that request. Your previous status has been restored.");
      setQuotes((prev) => prev.map((q) => (q.id === quoteId ? { ...q, status: prevStatus } : q)));
    } finally {
      setPendingId(null);
    }
  }

  function handleQuoteUpdated(updated: QuoteWithRelations) {
    setQuotes((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    openRequest(updated);
  }

  function handleQuoteDeleted(quoteId: string) {
    setQuotes((prev) => prev.filter((q) => q.id !== quoteId));
    setSelected(null);
  }

  return (
    <>
      <section className="requests-intro">
        <Landscape />
        <div>
          <div className="eyebrow">Studio overview</div>
          <h1>Client requests</h1>
          <p>
            {quotes.length
              ? `${quotes.length} request${quotes.length === 1 ? "" : "s"} across all stages`
              : "New quote requests from your website will appear here."}
          </p>
        </div>
      </section>
      <div className="studio-metrics">
        {counts.map(({ key, label, icon: Icon }) => (
          <div key={key} data-stage={key}>
            <span className="stage-icon">
              <Icon size={21} />
            </span>
            <div>
              <div>{label}</div>
              <strong>{quotes.filter((q) => q.status === key).length}</strong>
            </div>
          </div>
        ))}
        <div title="Events delivered across in-progress and finished requests">
          <div
            className="delivery-ring"
            role="img"
            aria-label={events.length ? percent + "% delivered" : "No events in production"}
          >
            <svg viewBox="0 0 42 42">
              <circle cx="21" cy="21" r="18" />
              <circle cx="21" cy="21" r="18" pathLength="100" strokeDasharray={percent + " 100"} />
            </svg>
            <small>{events.length ? percent + "%" : "–"}</small>
          </div>
          <div>
            Events delivered
            <strong>
              {delivered}
              <small> / {events.length}</small>
            </strong>
          </div>
        </div>
      </div>
      <div className="board-toolbar">
        <label className="find-client">
          <Search size={17} />
          <input
            type="search"
            aria-label="Search requests"
            placeholder="Search clients or events"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="view-options">
          <button aria-pressed={!list} onClick={() => setList(false)}>
            <LayoutGrid size={16} />
            Board
          </button>
          <button aria-pressed={list} onClick={() => setList(true)}>
            <List size={17} />
            List
          </button>
        </div>
        {!list && (
          <div className="board-nav">
            {[-1, 1].map((direction) => (
              <button
                key={direction}
                className="icon-btn"
                aria-label={direction === 1 ? "Next stages" : "Previous stages"}
                onClick={() => {
                  const el = track.current;
                  if (el) el.scrollBy({ left: direction * ((el.firstElementChild?.clientWidth || 230) + 16) });
                }}
              >
                {direction === 1 ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
              </button>
            ))}
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      {query && !matches.length ? (
        <p role="status" className="board-empty">
          No matching requests. <button onClick={() => setSearch("")}>Clear search</button>
        </p>
      ) : list ? (
        <div className="request-list">
          {!matches.length && <p className="board-empty">No requests yet</p>}
          {matches.map((q) => (
            <div key={q.id} data-stage={q.status}>
              <button onClick={() => openRequest(q)} disabled={!!pendingId}>
                <span className="avatar">{q.name[0]}</span>
                <span>
                  <strong>{q.name}</strong>
                  <small>{q.events.map((e) => e.label).join(", ")}</small>
                </span>
                <ArrowRight size={16} />
              </button>
              <StageSelect quote={q} move={move} disabled={!!pendingId} onPreview={() => openRequest(q, true)} />
            </div>
          ))}
        </div>
      ) : (
        <DndContext id="quotes-kanban" sensors={sensors} onDragEnd={handleDragEnd}>
          <div ref={track} className="request-track">
            {STATUS_COLUMNS.map((col) => (
              <Column
                move={move}
                key={col.status}
                status={col.status}
                label={col.label}
                items={byStatus.get(col.status) ?? []}
                pendingId={pendingId}
                onCardClick={openRequest}
              />
            ))}
          </div>
        </DndContext>
      )}

      {selected && (
        <QuoteDetailModal
          quote={selected.quote}
          previewOnOpen={selected.preview}
          onClose={() => setSelected(null)}
          onQuoteUpdated={handleQuoteUpdated}
          onQuoteDeleted={handleQuoteDeleted}
        />
      )}
    </>
  );
}

function Column({
  move,
  status,
  label,
  items,
  pendingId,
  onCardClick,
}: {
  move: Move;
  status: QuoteStatus;
  label: string;
  items: QuoteWithRelations[];
  pendingId: string | null;
  onCardClick: (q: QuoteWithRelations, preview?: boolean) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  const Icon = icons[status];
  return (
    <section className="request-lane" data-stage={status} data-over={isOver} ref={setNodeRef}>
      <div className="lane-title">
        <i />
        {status === "ACCEPTED" ? "Awaiting client" : label}
        <span>{items.length}</span>
      </div>
      {!items.length ? (
        <div className="lane-empty">
          <Icon size={24} strokeWidth={1.4} />
          <span>{isOver ? "Release to move" : "No requests"}</span>
        </div>
      ) : (
        items.map((q) => (
          <QuoteCard
            key={q.id}
            quote={q}
            disabled={!!pendingId}
            move={move}
            onClick={() => onCardClick(q)}
            onPreview={() => onCardClick(q, true)}
          />
        ))
      )}
    </section>
  );
}

function StageSelect({
  quote,
  move,
  disabled,
  onPreview,
}: {
  quote: QuoteWithRelations;
  move: Move;
  disabled: boolean;
  onPreview: () => void;
}) {
  return (
    <>
      {quote.status === "ACCEPTED" && (
        <button
          type="button"
          className="console-secondary request-preview"
          disabled={disabled}
          onClick={onPreview}
        >
          <Eye size={16} /> Preview email
        </button>
      )}
      <select
        className="stage-select"
        aria-label={"Stage for " + quote.name}
        disabled={disabled}
        value={quote.status}
        onChange={(e) => move(quote.id, e.target.value as QuoteStatus)}
      >
        {STATUS_COLUMNS.map((col) => (
          <option key={col.status} value={col.status}>
            {col.label}
          </option>
        ))}
      </select>
    </>
  );
}

function QuoteCard({
  quote,
  disabled,
  onClick,
  onPreview,
  move,
}: {
  quote: QuoteWithRelations;
  disabled: boolean;
  onClick: () => void;
  onPreview: () => void;
  move: Move;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: quote.id, disabled });
  const delivered = quote.events.filter((e) => e.productionStage === "DELIVERED").length;
  return (
    <article
      className="request-card"
      ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px,${transform.y}px,0)`, zIndex: 5 } : undefined}
      data-dragging={isDragging}
    >
      <button type="button" {...attributes} {...listeners} onClick={onClick} disabled={disabled}>
        <strong>{quote.name}</strong>
        <small>{quote.events.map((e) => e.label).join(", ")}</small>
        <small>
          {new Date(quote.createdAt).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "Asia/Kolkata",
          })}
        </small>
        {isEmailPending(quote) && (
          <small className="text-amber-400">
            <Mail size={13} /> Email not sent
          </small>
        )}
        {quote.status === "IN_PROGRESS" && quote.events.length > 0 && (
          <>
            <progress value={delivered} max={quote.events.length} aria-label="Events delivered" />
            <small>
              {delivered} of {quote.events.length} delivered
            </small>
          </>
        )}
      </button>
      <StageSelect quote={quote} move={move} disabled={disabled} onPreview={onPreview} />
    </article>
  );
}
