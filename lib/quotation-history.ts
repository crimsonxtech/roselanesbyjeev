import { quotationForRequest, standardTerms, type QuotationDraft } from "./quotation-draft";

export type SentQuotation = {
  id: string | null;
  sentAt: string;
  price: number | null;
  subject: string;
  to: string[];
};

export type QuotationRecord = {
  revision: string;
  termsVersion?: 1;
  draft: QuotationDraft;
  savedAt: string | null;
  history: SentQuotation[];
};

export type QuotationState = QuotationRecord & { suggested: boolean; version: string };
export type QuotationPreview = { review: string | null; html: string; subject: string; to: string[] };

export const mailPrefix = (quoteId: string) => "studio-quotation-mail:" + quoteId + ":";

// Before the archive, the studio stored either just a timestamp or the last draft.
// Never render an old email with the current client's details and call it a snapshot.
export function readQuotation(
  petal: boolean,
  quote: Parameters<typeof quotationForRequest>[1],
  row: { data: unknown; updatedAt: Date } | null,
): QuotationRecord & { suggested: boolean } {
  const previous = row?.data as QuotationRecord | QuotationDraft | undefined;
  // Older Petal drafts started with blank terms. Once edited or sent under
  // this version, an intentionally empty terms field must stay empty.
  function withTerms(draft: QuotationDraft) {
    return petal && !draft.terms.trim() ? { ...draft, terms: standardTerms(true) } : draft;
  }
  if (previous && "revision" in previous) {
    const draft = previous.termsVersion ? previous.draft : withTerms(previous.draft);
    return { ...previous, draft, suggested: false };
  }
  const sentAt = row?.updatedAt ?? quote.confirmationSentAt;
  return {
    ...quotationForRequest(petal, quote, previous && withTerms(previous)),
    revision: "initial",
    savedAt: null,
    history: sentAt
      ? [
          {
            id: null,
            sentAt: sentAt.toISOString(),
            price: previous?.price ?? quote.price,
            subject: previous?.subject || "Earlier quotation",
            to: [],
          },
        ]
      : [],
  };
}

export function updateQuotation(
  history: SentQuotation[],
  draft: QuotationDraft,
  revision: string,
  now: Date,
  sent?: { subject: string; to: string[] },
): QuotationRecord {
  const timestamp = now.toISOString();
  return {
    revision,
    termsVersion: 1,
    draft,
    savedAt: sent ? null : timestamp,
    history: sent
      ? [{ id: revision, sentAt: timestamp, price: draft.price, subject: sent.subject, to: sent.to }, ...history]
      : history,
  };
}
