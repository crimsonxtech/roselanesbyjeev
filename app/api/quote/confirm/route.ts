import { createHash } from "node:crypto";
import { requireSession } from "@/lib/require-session";
import { sender } from "@/lib/studio-email";
import { studioRoute, isPetal } from "@/lib/studio-server";
import { NextResponse } from "next/server";
import { getResend } from "@/lib/resend";
import { studioDb } from "@/lib/prisma";
import { quotationForRequest, quotationKey, validateQuotation, type QuotationDraft } from "@/lib/quotation-draft";
import { quotationEmail } from "@/lib/quotation-email";

const failure = (error: string, status = 400) => NextResponse.json({ error }, { status });
const unavailable = () =>
  failure("Only requests in Awaiting Client can be quoted. Refresh Studio and check the request.", 409);

async function getDraft(request: Request) {
  if (!(await requireSession())) return failure("Sign in again.", 401);
  const id = new URL(request.url).searchParams.get("quoteId");
  if (!id) return failure("Missing quote.");
  const db = studioDb();
  const quote = await db.quote.findUnique({
    where: { id },
    select: {
      status: true,
      price: true,
      confirmationSentAt: true,
      message: true,
      events: { select: { label: true } },
    },
  });
  if (!quote) return failure("Quote not found.", 404);
  if (quote.status !== "ACCEPTED") return unavailable();
  const last = await db.siteContent.findUnique({ where: { section: quotationKey(id) } });
  return NextResponse.json(
    {
      ...quotationForRequest(isPetal(), quote, last?.data as QuotationDraft | undefined),
      previous: !!last,
      lastSent: last?.updatedAt ?? quote.confirmationSentAt,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

async function handlePOST(request: Request) {
  if (!(await requireSession())) return failure("Sign in again.", 401);
  const body = await request.json().catch(() => null);
  if (typeof body?.quoteId !== "string" || !body.quoteId) return failure("Missing quote.");
  if (body.action !== "preview" && body.action !== "send")
    return failure("Open the quotation editor and preview the email first.");
  const draft: QuotationDraft = body.draft;
  const invalid = validateQuotation(draft, body.action);
  if (invalid) return failure(invalid);
  const db = studioDb();
  const include = { events: { include: { services: true } }, addOns: true } as const;
  const quote = await db.quote.findUnique({ where: { id: body.quoteId }, include });
  if (!quote) return failure("Quote not found.", 404);
  if (quote.status !== "ACCEPTED") return unavailable();
  if (!quote.events.length) return failure("Add an event to this request before sending.");
  const primary = quote.email.trim().toLowerCase(),
    extra = quote.additionalEmail?.trim().toLowerCase();
  const to = extra ? [primary, extra] : [primary];
  if (primary === extra || to.some((email) => !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)))
    return failure("Check the email addresses in Edit request.");
  const message = {
    from: sender(),
    to,
    bcc: ["roselanesbyjeev@gmail.com"],
    replyTo: "roselanesbyjeev@gmail.com",
    subject: draft.subject.trim(),
    html: quotationEmail(quote, draft),
  };
  // Bind the review to the current recipients, content and previous send. A
  // deliberate resend gets a fresh key, while retries of one review share a key.
  const review = createHash("sha256")
    .update(JSON.stringify([isPetal(), quote.id, quote.confirmationSentAt, message]))
    .digest("hex");
  if (body.action === "preview")
    return NextResponse.json({
      review: draft.price ? review : null,
      to,
      subject: message.subject,
      html: message.html,
    });
  const stale = () =>
    failure("This quotation has changed or was already sent. Reopen it and review the latest details.", 409);
  if (body.review !== review) return stale();
  const mail = getResend();
  if (!mail) return failure("Email service is not configured.", 503);
  const sentAt = new Date();
  const changed = new Error("Request changed");
  try {
    const sent = await db.$transaction(
      async (tx) => {
        const claimed = await tx.quote.updateMany({
          where: { id: quote.id, confirmationSentAt: quote.confirmationSentAt },
          data: { price: draft.price, confirmationSentAt: sentAt },
        });
        if (!claimed.count) return false;
        // The Petal schema uses a domain over the public status enum.
        // Check the value after locking the row, without a cross-schema enum comparison.
        const current = await tx.quote.findUnique({ where: { id: quote.id }, include });
        if (
          current?.status !== "ACCEPTED" ||
          current.email !== quote.email ||
          current.additionalEmail !== quote.additionalEmail ||
          quotationEmail(current, draft) !== message.html
        ) {
          throw changed;
        }
        const section = quotationKey(quote.id);
        await tx.siteContent.upsert({
          where: { section },
          create: { section, data: draft },
          update: { data: draft },
        });
        const result = await mail.emails.send(message, { idempotencyKey: "quotation-" + review });
        if (result.error || !result.data?.id) throw new Error("Email submission failed");
        return true;
      },
      { timeout: 20000 },
    );
    return sent ? NextResponse.json({ success: true, sentAt, price: draft.price }) : stale();
  } catch (error) {
    if (error === changed) return stale();
    return failure("We couldn’t confirm the send. Check the studio inbox before retrying.", 502);
  }
}

export const GET = studioRoute(getDraft, true);
export const POST = studioRoute(handlePOST, true);
