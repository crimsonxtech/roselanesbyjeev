import { studioEmail } from "@/lib/studio-email";
import { isPetal } from "@/lib/studio-server";
import { PETAL_HOST } from "@/lib/studios";
import { groups, type QuotationDraft } from "./quotation-draft";

type Service = { name: string; qty: number };
type EventItem = { label: string; date: string; venue: string; services: Service[] };
export type QuoteDetails = { name: string; events: EventItem[]; addOns: Service[] };

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function money(value: number) {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function renderEvents(events: EventItem[]) {
  return events
    .map(
      (event, index) => studioEmail`
    <div style="margin:0 0 18px;border:1px solid rgba(131,17,50,.12);border-radius:14px;overflow:hidden;background:#fff;">
      <div style="padding:14px 18px;background:#831132;color:#eeddb8;font:19px Georgia,serif;">
        Event ${index + 1} — ${escapeHtml(event.label)}
      </div>
      <div style="padding:16px 18px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
          <tr>
            <td style="width:50%;padding:0 10px 12px 0;vertical-align:top;">
              <div style="font:10px Arial,sans-serif;text-transform:uppercase;letter-spacing:1.1px;color:#8a6d58;">Date</div>
              <div style="margin-top:4px;font:14px Arial,sans-serif;color:#3f0a18;">${escapeHtml(event.date)}</div>
            </td>
            <td style="width:50%;padding:0 0 12px 10px;vertical-align:top;">
              <div style="font:10px Arial,sans-serif;text-transform:uppercase;letter-spacing:1.1px;color:#8a6d58;">Venue</div>
              <div style="margin-top:4px;font:14px Arial,sans-serif;color:#3f0a18;">${escapeHtml(event.venue)}</div>
            </td>
          </tr>
        </table>
        <div style="margin:5px 0 7px;font:10px Arial,sans-serif;text-transform:uppercase;letter-spacing:1.1px;color:#8a6d58;">Selected services</div>
        ${event.services
          .map(
            (service) => studioEmail`
          <div style="padding:8px 0;border-bottom:1px solid rgba(131,17,50,.07);font:14px Arial,sans-serif;color:#3f0a18;">
            ${escapeHtml(service.name)}
            <span style="float:right;color:#831132;font-weight:600;">× ${service.qty}</span>
          </div>
        `,
          )
          .join("")}
      </div>
    </div>
  `,
    )
    .join("");
}

function renderList(items: string[]) {
  return items
    .map((item) => {
      const [heading, ...body] = item.split("\n");
      const description = body.join("\n").trim();

      return studioEmail`
      <div style="margin:0 0 24px;">
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.4;font-weight:700;color:#831132;">
          ${escapeHtml(heading)}
        </div>
        ${
          description
            ? `<div style="margin-top:6px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.65;color:#4d3c34;">
                ${escapeHtml(description).replace(/\n/g, "<br>")}
              </div>`
            : ""
        }
      </div>
    `;
    })
    .join("");
}

function renderAddOns(items: Service[]) {
  if (!items?.length) return "";
  return studioEmail`
    <h2 style="margin-top:30px;font:22px Georgia,serif;font-weight:400;color:#831132;">Add-ons</h2>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">
      ${items
        .map(
          (item) => studioEmail`
        <tr>
          <td style="padding:0 0 9px;font:14px Arial,sans-serif;line-height:1.55;color:#3f0a18;">
            ${escapeHtml(item.name)}
            <span style="float:right;color:#831132;font-weight:600;">× ${item.qty}</span>
          </td>
        </tr>
      `,
        )
        .join("")}
    </table>
  `;
}

function renderDeliverables(draft: QuotationDraft) {
  return groups
    .map((group) => {
      const items = draft.deliverables.filter((d) => d.group === group);
      if (!items.length) return "";
      return studioEmail`<h3 style="margin:20px 0 14px;font:700 18px Georgia,serif;color:#831132;text-transform:uppercase;text-align:center;">${group}</h3>
   ${renderList(items.map((item) => item.title + "\n" + item.details))}`;
    })
    .join("");
}

export function quotationEmail(quote: QuoteDetails, draft: QuotationDraft) {
  const logo = isPetal()
    ? `<img src="https://${PETAL_HOST}/petalstories/logo-email.png" width="200" alt="Petal Stories" style="display:block;max-width:100%;height:auto;margin:0 auto;color:#982c51;font:24px Georgia,serif">`
    : '<div style="font:700 30px Georgia,serif;color:#eeddb8">Roselanes by Jeev</div>';
  return studioEmail`
  <!doctype html>
  <html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
    <body style="margin:0;background:#f7ede0;padding:18px 2%;overflow-wrap:anywhere;">
      <div style="max-width:720px;margin:0 auto;background:#fff;border:1px solid rgba(131,17,50,.12);border-radius:18px;overflow:hidden;">
        <div style="padding:28px 20px;background:${isPetal() ? "#f6daca" : "#2b0510"};text-align:center;">
          ${logo}
          <div style="margin-top:9px;font:600 10px Arial,sans-serif;text-transform:uppercase;letter-spacing:2px;color:${isPetal() ? "#8b284b" : "#f7ede0"}">Luxé wedding and lifestyle photography</div>
        </div>

        <div style="padding:5%;">
          <p style="margin:0 0 6px;font:11px Arial,sans-serif;text-transform:uppercase;letter-spacing:1.4px;color:#8a6d58;">Quotation</p>
          <h1 style="margin:0 0 16px;font:32px Georgia,serif;font-weight:400;color:#831132;">
            Dear ${escapeHtml(quote.name)},
          </h1>

          <p style="margin:0 0 22px;font:15px Arial,sans-serif;line-height:1.7;color:#4d3c34;">
            ${escapeHtml(draft.introduction).replace(/\n/g, "<br>")}
          </p>

          <div style="margin:0 0 25px;padding:20px;border:1px solid rgba(131,17,50,.13);border-radius:14px;background:#fffaf5;">
            <div style="font:10px Arial,sans-serif;text-transform:uppercase;letter-spacing:1.2px;color:#8a6d58;">Quoted amount</div>
            <div style="margin-top:5px;font:36px Georgia,serif;color:#831132;">${draft.price ? money(draft.price) : "Amount pending"}</div>
          </div>

          <!-- EVENTS -->
          <h2 style="margin:0 0 20px;font-family:Georgia,'Times New Roman',serif;font-size:25px;line-height:1.3;font-weight:700;color:#2b0510;">
            Your Event Details
          </h2>

          ${renderEvents(quote.events)}

          ${renderAddOns(quote.addOns)}


          <h2 style="margin:32px 0 20px;font:700 25px Georgia,serif;color:#2b0510;">Deliverables</h2>
          ${renderDeliverables(draft)}
          ${
            draft.terms.trim()
              ? studioEmail`
            <h2 style="margin:32px 0 20px;font:700 25px Georgia,serif;color:#2b0510;">Terms and Conditions</h2>
            ${renderList(draft.terms.trim().split(/\n\s*\n/))}
          `
              : ""
          }
          <div style="margin-top:26px;padding:18px;background:#fffaf5;border-radius:14px;font:14px/1.65 Arial,sans-serif;color:#4d3c34">
            ${escapeHtml(draft.closing).replace(/\n/g, "<br>")}
            <div style="margin-top:10px">
              <a style="color:#831132" href="tel:+919550044475">+91 95500 44475</a><br>
              <a style="color:#831132" href="mailto:roselanesbyjeev@gmail.com">roselanesbyjeev@gmail.com</a>
            </div>
          </div>
          <div style="margin-top:26px;font:italic 22px Georgia,serif;color:#831132;">With love,<br>Roselanes by Jeev</div>
        </div>
      </div>
    </body>
  </html>`;
}
