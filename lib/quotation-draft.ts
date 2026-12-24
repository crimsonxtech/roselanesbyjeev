const DEFAULT_DELIVERABLES = [
  `Edited
Edited photos from all events, based on the number of events, delivered on cloud. All the raw photos will be delivered through HDDs.`,
  `Cinematic Film
A cinematic film of 5-7 minutes with the best footage from your events, edited according to our style, to be delivered on cloud. (You can suggest any number of changes within a week of a delivery.)`,
  `One Hour Traditional Video
A traditional video of about 30 to 60 min each depending on the event, with the best footage from your events. If you need a dedicated video specific to an event, additional charges are applicable at RS. 10,000/- and event raw videos will be delivered through HDDs, just as they are shot in clips.`,
  `Note: Cloud deliverables will be available for 1 year from delivery`,
];

export function standardTerms(petal: boolean) {
  const album = petal ? "1 Print Album (25 sheets)" : "2 Print Albums (25 sheets in each album)";
  const terms = [
    `Travel Expenses
You shall arrange for the travel and accommodation of our shoot crew for all your events occurring in places away from our offices.`,
    `Change of Plans
Any change of plans or postponement of events will be accommodated with the best team available on the new dates and chargeable depending on the type of events and crew required.`,
    `Event timings
Any events happening at home will be considered within 6 hours. In case of any extension in timings, it has to be intimated in the group, not to the team.`,
    `${album}
Please note that the ${petal ? "album" : "albums"} will be hand-picked and designed by us. We need you to suggest any changes within 3 days, after which, if no changes are suggested, ${petal ? "it" : "they"} will go into printing. (₹10,000 for an extra album and ₹875 for each additional sheet in albums.)`,
    `HDDs
We need 2 hard drives from the client side. This helps us maintain a secure backup, and we will return your hard drives with all event raw data dumps and edited files.`,
    `Food & Dining Coverage
We don't cover food and dining areas, as the guests could feel inconvenienced being watched and recorded. We cover only the setups and keep the shots minimal.`,
    `Cloud Expiry
All the photos and videos shared on cloud will expire in 1 year from the date of delivery. Please download & save the data needed before they expire.`,
  ];
  if (!petal) terms.unshift(DEFAULT_DELIVERABLES[3]);
  return terms.join("\n\n");
}

export function termSections(text: string) {
  return text
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean);
}

export const groups = ["Photos", "Videos", "Print album", "Other"] as const;
export type Deliverable = { group: (typeof groups)[number]; title: string; details: string };
export type QuotationDraft = {
  price: number;
  subject: string;
  introduction: string;
  deliverables: Deliverable[];
  terms: string;
  closing: string;
};

export function ceremonyPackage(): Deliverable[] {
  return [
    { group: "Photos", title: "Haldi ceremony", details: "200+ edited photographs from the Haldi ceremony." },
    {
      group: "Photos",
      title: "Half Saree ceremony",
      details: "500+ edited photographs from the Half Saree ceremony.",
    },
    {
      group: "Videos",
      title: "Cinematic short film",
      details: "One edited 5–7 minute cinematic film combining highlights from both ceremonies.",
    },
    {
      group: "Videos",
      title: "Haldi ceremony · Full-length video",
      details: "An edited video of the Haldi ceremony, 20–30 minutes long.",
    },
    {
      group: "Videos",
      title: "Half Saree ceremony · Full-length video",
      details: "An edited video of the Half Saree ceremony, over 30 minutes long.",
    },
    {
      group: "Print album",
      title: "One photo album",
      details: "A selection of photographs from both ceremonies in one printed album.",
    },
  ];
}

export function newQuotation(petal: boolean, price: number | null): QuotationDraft {
  const studio = petal ? "Petal Stories" : "Roselanes by Jeev";
  return {
    subject: "Quotation — " + studio,
    price: price ?? 0,
    introduction:
      "Thank you for choosing " +
      studio +
      ". Here is your quotation with the services and deliverables included in your package.",
    deliverables: petal
      ? [{ group: "Photos", title: "Family portraits", details: "Edited family portraits from your session." }]
      : DEFAULT_DELIVERABLES.slice(0, 3).map((item, i) => {
          const [title, ...details] = item.split("\n");
          return { group: i === 0 ? "Photos" : "Videos", title, details: details.join("\n") };
        }),
    terms: standardTerms(petal),
    closing: "To confirm your booking or discuss the package, please contact us by phone or email.",
  };
}

type RequestDetails = {
  price: number | null;
  confirmationSentAt: Date | null;
  events: { label: string }[];
  message: string | null;
};

export function quotationForRequest(petal: boolean, quote: RequestDetails, saved?: QuotationDraft) {
  const defaults = newQuotation(petal, quote.price);
  const draft = saved ?? defaults;
  if (!petal) return { draft, suggested: false };

  // Older emails stored only a send date. The public form also used "Family"
  // for ceremonies, so an older request can have no specific event labels.
  const description = [...quote.events.map((event) => event.label), quote.message].join(" ");
  const haldi = /\bhaldi\b/i.test(description);
  const halfSaree = /\bhalf[\s-]*sa(?:ree|ri)\b/i.test(description);
  const legacy = !!quote.confirmationSentAt || !!saved;
  const generic = quote.events.every(({ label }) =>
    /^(family( session)?|other|session|event)$/i.test(label.trim()),
  );
  const ceremony = (haldi && halfSaree) || (legacy && (haldi || halfSaree || generic));
  // Only upgrade the old placeholder. A newly chosen family package must survive reopening.
  const first = draft.deliverables[0];
  const placeholder =
    draft.deliverables.length === 1 &&
    first.group === "Photos" &&
    first.title === "Family portraits" &&
    first.details === "Family portraits as agreed for your session.";
  if (!ceremony || (saved && draft.deliverables.length && !placeholder)) return { draft, suggested: false };
  return { draft: { ...draft, deliverables: ceremonyPackage() }, suggested: true };
}

export function validateQuotation(draft: QuotationDraft, mode: "preview" | "send" = "send") {
  if (
    !draft ||
    !Number.isSafeInteger(draft.price) ||
    draft.price < (mode === "preview" ? 0 : 1) ||
    draft.price > 999999999
  )
    return "Enter the quotation amount in whole rupees.";
  if (
    typeof draft.subject !== "string" ||
    !draft.subject.trim() ||
    draft.subject.length > 180 ||
    /[\r\n]/.test(draft.subject)
  )
    return "Enter a subject of up to 180 characters on one line.";
  if (
    typeof draft.introduction !== "string" ||
    typeof draft.closing !== "string" ||
    typeof draft.terms !== "string" ||
    draft.introduction.length > 2000 ||
    draft.closing.length > 2000 ||
    draft.terms.length > 12000
  )
    return "Check the introduction, closing message and terms.";
  if (!Array.isArray(draft.deliverables) || !draft.deliverables.length || draft.deliverables.length > 40)
    return "Include between 1 and 40 deliverables.";
  for (const item of draft.deliverables) {
    if (
      !item ||
      !groups.includes(item.group) ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      item.title.length > 150 ||
      typeof item.details !== "string" ||
      !item.details.trim() ||
      item.details.length > 2000
    )
      return "Give each deliverable a title and description, or remove the unused item.";
  }
  if (JSON.stringify(draft).length > 40000) return "Please shorten the quotation before sending.";
  return "";
}

export const quotationKey = (id: string) => "studio-quotation:" + id;
