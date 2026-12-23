import {familyServices} from "../studios";
import { DEFAULTS, type SiteContentMap } from "../site-content";

const artwork = (name: string, alt: string) => {
  const url = `/petalstories/${name}.svg`;
  return { key: "", url, thumbUrl: url, width: 800, height: 1200, alt };
};

export const petalDefaults: SiteContentMap = {
  quote: {
    ...DEFAULTS.quote, subtitle:"Maternity, Newborn & Family Photography",
    confirmation:"Thanks for reaching out to Petal Stories. We've received your quote request and will be in touch with you soon.",
    budgets:["Under ₹25,000", "₹25,000 – ₹50,000", "Above ₹50,000", "Open to suggestions"],
    events:["Maternity", "Newborn", "Baby milestone", "Birthday", "Family"],
    services: familyServices, extras:["Photo album", "Framed prints", "Extra portraits"],
  },
  hero: {
    tagline: "Maternity, newborn & family photography",
    headlineItalic: "Little",
    headlineBrand: "Beginnings",
    headlineLine2: "Forever Yours",
    stats: ["Maternity", "Newborn", "Family"].map(label => ({ value: 0, label })),
    primaryCta: "Get a Quote",
    secondaryCta: "Explore Portfolio →",
    images: [
      artwork("mother", "A mother cradling her baby"),
      artwork("bloom", "A rose in bloom"),
      artwork("moon", "A crescent moon and stars"),
      artwork("sprig", "A stem of little leaves"),
    ],
  },
  about: {
    ...DEFAULTS.about,
    headingBrand: "Petal Stories",
    image: artwork("studio", "Petal Stories emblem"),
    founderTitle: "Founder & Lead Photographer",
    intro: "We celebrate the journey of motherhood, the wonder of little beginnings and the little moments that live forever in a family’s heart.",
    story: "A rose inspired our name. Its petals are the little ones, held close by a mother’s love. In our sessions we follow your family’s rhythm, pausing for feeds, quiet cuddles and the sudden burst of laughter that feels just like home.",
    quote: "A creative expression by The Roselanes by Jeev.",
  },
  contact: {
    ...DEFAULTS.contact,
    instagramUrl: "https://www.instagram.com/_petal_stories__/",
    instagramHandle: "@_petal_stories__",
    headingItalic: "Tell Us",
    headingBrand: "Your Story",
    studioLine1: "Petal Stories by Roselanes",
    whatsappMessage: "Hi Petal Stories, I’d love to plan a family photography session.",
    purposes: DEFAULTS.contact.purposes.map(p => p.id !== "enquiry" ? p : {
      ...p, label: "What would you love to remember?",
      placeholder: "Maternity, newborn or family session, preferred dates, location and any ideas you have…",
    }),
  },
};
