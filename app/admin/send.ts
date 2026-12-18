"use server";
import { headers } from "next/headers";
import { requireSession } from "@/lib/require-session";
import { isPetalHost } from "@/lib/studios";
import { withStudio } from "@/lib/studio-server";
import { sender } from "@/lib/studio-email";
import { studioDb } from "@/lib/prisma";
import { getResend } from "@/lib/resend";
import { letter, validate, inbox, type Quote, type Sent } from "./quotation";

export async function sendQuote(id: string, revision: number, quote: Quote, confirmed: boolean) {
  if (!isPetalHost((await headers()).get("host")) || !(await requireSession()))
    return { error: "Please sign in again before sending." };
  if (
    confirmed !== true ||
    typeof id !== "string" ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    !Number.isSafeInteger(revision) ||
    revision < 1
  )
    return { error: "Review the quotation and confirm both recipients." };
  const error = validate(quote);
  if (error) return { error };
  const mail = getResend();
  if (!mail) return { error: "Email is not configured. Please check the Resend settings." };
  return withStudio(true, async () => {
    const db = studioDb();
    const prefix = "admin-quote:" + id + ":";
    const key = prefix + revision;
    const saved: Sent = { id, revision, quote, date: new Date().toISOString() };
    const subject =
      "Petal Stories · " +
      (revision > 1 ? "Revised quotation v" + revision : "Quotation") +
      " for " +
      quote.name;
    const common = { subject, from: sender(), html: letter(quote, revision) };
    try {
      // The unique section key serializes competing sends of the same revision.
      // A retry after an ambiguous network failure uses the same Resend batch key.
      return await db.$transaction(
        async (tx) => {
          if (
            revision > 1 &&
            !(await tx.siteContent.findUnique({ where: { section: prefix + (revision - 1) } }))
          )
            return { error: "Please reopen the latest quotation." };
          await tx.siteContent.create({ data: { section: key, data: saved } });
          const result = await mail.batch.send(
            [
              { ...common, to: [quote.email], replyTo: inbox },
              {
                ...common,
                to: [inbox],
                subject: "Studio copy · " + subject,
                replyTo: quote.email,
                html: "<p>Client email: " + quote.email.replaceAll("&", "&amp;") + "</p>" + common.html,
              },
            ],
            { idempotencyKey: key },
          );
          if (result.error || result.data?.data.length !== 2) throw new Error("Email submission failed");
          return { saved };
        },
        { timeout: 20000 },
      );
    } catch {
      const existing = await db.siteContent.findUnique({ where: { section: key } });
      if (existing) return { error: "This version has already been sent. Reload to open the latest version." };
      return { error: "We couldn’t confirm the send. Check Resend before retrying this version." };
    }
  });
}
