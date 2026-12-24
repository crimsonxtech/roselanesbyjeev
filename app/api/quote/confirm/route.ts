import { createHash, randomUUID } from "node:crypto";
import { requireSession } from "@/lib/require-session";
import { sender } from "@/lib/studio-email";
import { studioRoute, isPetal } from "@/lib/studio-server";
import { NextResponse } from "next/server";
import { getResend } from "@/lib/resend";
import { studioDb } from "@/lib/prisma";
import { quotationKey, validateQuotation, type QuotationDraft } from "@/lib/quotation-draft";
import { mailPrefix, readQuotation, updateQuotation } from "@/lib/quotation-history";
import { quotationEmail } from "@/lib/quotation-email";
import type { Prisma } from "@/generated/prisma/client";

const failure = (error: string, status = 400) => NextResponse.json({ error }, { status });
const unavailable = () =>
  failure("Only requests in Awaiting Client can be quoted. Refresh Studio and check the request.", 409);
const stale = () => failure("This request was updated or sent elsewhere. Reopen it before continuing.", 409);
const respond = (value: unknown) =>
  NextResponse.json(value, { headers: { "Cache-Control": "private, no-store" } });
const digest = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const byId = { id: "asc" } as const;
const include = {
  events: { orderBy: byId, include: { services: { orderBy: byId } } },
  addOns: { orderBy: byId },
};
type RequestQuote = Prisma.QuoteGetPayload<{ include: typeof include }>;
const version = (quote: RequestQuote, revision: string) => digest([isPetal(), quote, revision]);

async function getDraft(request: Request) {
  if (!(await requireSession())) return failure("Sign in again.", 401);
  const params = new URL(request.url).searchParams;
  const id = params.get("quoteId");
  if (!id) return failure("Missing quote.");
  const db = studioDb();
  const quote = await db.quote.findUnique({ where: { id }, include });
  if (!quote) return failure("Quote not found.", 404);
  const row = await db.siteContent.findUnique({ where: { section: quotationKey(id) } });
  const state = readQuotation(isPetal(), quote, row);
  const messageId = params.get("messageId");
  if (messageId) {
    if (!state.history.some((entry) => entry.id === messageId)) return failure("Email not found.", 404);
    const copy = await db.siteContent.findUnique({ where: { section: mailPrefix(id) + messageId } });
    return copy ? respond(copy.data) : failure("Email not found.", 404);
  }
  if (params.has("history")) return respond(state.history);
  if (quote.status !== "ACCEPTED") return unavailable();
  return respond({ ...state, version: version(quote, state.revision) });
}

async function handlePOST(request: Request) {
  if (!(await requireSession())) return failure("Sign in again.", 401);
  const body = await request.json().catch(() => null);
  if (typeof body?.quoteId !== "string" || !body.quoteId) return failure("Missing quote.");
  const { action, quoteId: id } = body;
  if (action !== "preview" && action !== "send" && action !== "save") return failure("Unknown quotation action.");
  const draft: QuotationDraft = body.draft;
  const invalid = validateQuotation(draft, action === "send" ? "send" : "preview");
  if (invalid) return failure(invalid);
  const db = studioDb();
  const section = quotationKey(id);
  const [quote, row] = await Promise.all([
    db.quote.findUnique({ where: { id }, include }),
    db.siteContent.findUnique({ where: { section } }),
  ]);
  if (!quote) return failure("Quote not found.", 404);
  if (quote.status !== "ACCEPTED") return unavailable();
  const state = readQuotation(isPetal(), quote, row);
  if (body.version !== version(quote, state.revision)) return stale();

  const primary = quote.email.trim().toLowerCase(),
    extra = quote.additionalEmail?.trim().toLowerCase();
  const to = extra ? [primary, extra] : [primary];
  if (action !== "save") {
    if (!quote.events.length) return failure("Add an event to this request before sending.");
    if (primary === extra || to.some((email) => !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)))
      return failure("Check the email addresses in Edit request.");
  }
  const message = {
    from: sender(),
    to,
    bcc: ["roselanesbyjeev@gmail.com"],
    replyTo: "roselanesbyjeev@gmail.com",
    subject: draft.subject.trim(),
    html: quotationEmail(quote, draft),
  };
  const review = digest([body.version, message]);
  if (action === "preview")
    return respond({ review: draft.price ? review : null, to, subject: message.subject, html: message.html });
  const sending = action === "send";
  if (sending && body.review !== review) return stale();
  const mail = sending ? getResend() : null;
  if (sending && !mail) return failure("Email service is not configured.", 503);
  const changed = new Error("Request changed");
  try {
    const result = await db.$transaction(
      async (tx) => {
        // Serialize draft saves and deliberate resends on the same request, including
        // the first save when no workspace row exists yet.
        const locked = await tx.quote.updateMany({
          where: { id, confirmationSentAt: quote.confirmationSentAt, price: quote.price },
          data: { price: quote.price },
        });
        if (!locked.count) throw changed;
        const current = await tx.quote.findUnique({ where: { id }, include });
        const latest = await tx.siteContent.findUnique({ where: { section } });
        if (!current || version(current, readQuotation(isPetal(), current, latest).revision) !== body.version)
          throw changed;

        const now = new Date();
        const revision = randomUUID();
        const record = updateQuotation(state.history, draft, revision, now, mail ? message : undefined);
        if (mail) {
          await tx.siteContent.create({ data: { section: mailPrefix(id) + revision, data: message } });
          await tx.quote.update({ where: { id }, data: { price: draft.price, confirmationSentAt: now } });
          current.price = draft.price;
          current.confirmationSentAt = now;
        }
        await tx.siteContent.upsert({
          where: { section },
          create: { section, data: record },
          update: { data: record },
        });
        if (mail) {
          // One provider key per review. A successful send advances the revision,
          // so sending identical content again creates another independent email.
          const response = await mail.emails.send(message, { idempotencyKey: "quotation-" + review });
          if (response.error || !response.data?.id) throw new Error("Email submission failed");
        }
        return { ...record, suggested: false, version: version(current, revision) };
      },
      { timeout: 20000 },
    );
    return respond(result);
  } catch (error) {
    if (error === changed) return stale();
    return sending
      ? failure("We couldn’t confirm the send. Check the studio inbox before retrying.", 502)
      : failure("Couldn’t save the draft. Your edits are still here.", 500);
  }
}

export const GET = studioRoute(getDraft, true);
export const POST = studioRoute(handlePOST, true);
