import "server-only";
import type { Quote } from "./quotation";

export const initial: Quote = {
  name: "Arjun & Sahara",
  email: "",
  event: "Half saree ceremony & dhoti ceremony",
  budget: 55000,
  Requirements: [
    "1 candid photographer",
    "1 cinematic videographer",
    "1 traditional photographer",
    "1 traditional videographer",
  ].map((title) => ({ title, detail: "" })),
  Deliverables: [
    {
      title: "Edited photos",
      detail:
        "We’ll deliver edited photos on the cloud. The number of photos will depend on the celebrations at your event. We’ll provide all raw photos on your hard drives.",
    },
    {
      title: "Cinematic film",
      detail:
        "A 3–4 minute film featuring the best moments from your event, edited in our style and delivered on the cloud. You may suggest any number of changes within one week of delivery.",
    },
    {
      title: "Traditional video",
      detail:
        "A traditional video of approximately 30 minutes or more, depending on the event, featuring the best footage. We’ll also provide the raw video clips on your hard drives exactly as recorded.",
    },
  ],
  "Terms and conditions": [
    {
      title: "Travel expenses",
      detail: "Please arrange travel and accommodation for our crew for all events held away from our offices.",
    },
    {
      title: "Change of plans",
      detail:
        "For changes or postponements, we’ll arrange the best team available on the new dates. Additional charges will depend on the events and crew required.",
    },
    {
      title: "Event timings",
      detail:
        "Home events include up to six hours of coverage. Please communicate any extensions in the group chat instead of directly to the on-site team.",
    },
    {
      title: "1 print album · 25 sheets",
      detail:
        "We’ll hand-pick and design your album. Please suggest changes within three days of receiving the design. If we receive no changes, we’ll send the album for printing.",
    },
    {
      title: "Hard drives",
      detail:
        "Please provide two hard drives so we can maintain a secure backup. We’ll return them with all raw event footage, photos and edited files.",
    },
    {
      title: "Food and dining coverage",
      detail:
        "For guests’ comfort, we limit coverage to a few shots of the setups and avoid filming guests in dining areas.",
    },
    {
      title: "Cloud expiry",
      detail:
        "All photos and videos shared on the cloud expire one year from delivery. Please download and save your files before they expire.",
    },
  ],
};
