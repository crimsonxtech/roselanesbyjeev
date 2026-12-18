import { PETAL_HOST } from "@/lib/studios";

export const inbox = "roselanesbyjeev@gmail.com";
export const phone = "+91 95500 44475";
export const groups = ["Requirements", "Deliverables", "Terms and conditions"] as const;
export type Group = (typeof groups)[number];
export type Item = { title: string; detail: string };
export type Quote = { name: string; email: string; event: string; budget: number } & Record<Group, Item[]>;
export type Sent = { id: string; revision: number; quote: Quote; date: string };

export function validate(q: Quote) {
  if (
    !q ||
    ![q.name, q.event, q.email].every(
      (s) => typeof s === "string" && s.trim() && s.length <= 200 && !/[\r\n]/.test(s),
    )
  )
    return "Enter a client name, email and event.";
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(q.email)) return "Enter one valid client email.";
  if (!Number.isSafeInteger(q.budget) || q.budget < 1 || q.budget > 999999999)
    return "Enter a budget in whole rupees.";
  for (const key of groups) {
    const list = q[key];
    if (
      !Array.isArray(list) ||
      list.length > 50 ||
      list.some(
        (i) =>
          !i ||
          typeof i.title !== "string" ||
          !i.title.trim() ||
          i.title.length > 200 ||
          typeof i.detail !== "string" ||
          i.detail.length > 4000,
      )
    )
      return "Give each item a title or remove it.";
  }
  if (!q.Requirements.length || !q.Deliverables.length)
    return "Include at least one requirement and one deliverable.";
  if (JSON.stringify(q).length > 40000) return "Please shorten the quotation before sending.";
  return "";
}
export const rupees = (value: number) => "₹" + value.toLocaleString("en-IN");
function safe(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\n", "<br>");
}
export function letter(q: Quote, version: number, preview = false) {
  const logo = (preview ? "" : "https://" + PETAL_HOST) + "/petalstories/logo-email.png";
  const sections = groups
    .map((key) =>
      q[key].length
        ? `<h2 style="font:normal 24px Georgia,serif;color:#982c51;border-top:1px solid #ebd5cc;padding-top:22px;margin:28px 0 14px">${key}</h2>${q[key].map((i) => `<p style="margin:0 0 14px"><strong>${safe(i.title)}</strong>${i.detail ? `<br><span style="color:#594447">${safe(i.detail)}</span>` : ""}</p>`).join("")}`
        : "",
    )
    .join("");
  return `<div style="background:#faece4;padding:14px 2%;font:15px/1.65 Arial,sans-serif;color:#39262b;overflow-wrap:anywhere">
 <div style="max-width:640px;margin:auto;background:#fffdfa;border-radius:20px;overflow:hidden">
 <div style="text-align:center;background:#f6daca;padding:32px 14px;color:#982c51">
 <img src="${logo}" alt="Petal Stories" width="200" height="64" style="display:block;margin:0 auto;max-width:100%;height:auto;border:0;font:24px Georgia,serif;color:#982c51">
 <div style="font-size:11px;letter-spacing:2px;margin-top:10px">${version > 1 ? "REVISED QUOTATION · V" + version : "PHOTOGRAPHY QUOTATION"}</div></div>
 <div style="padding:4% 6%">
 <h1 style="font:normal 28px Georgia,serif;margin:8px 0">Dear ${safe(q.name)},</h1>
 <p>${version > 1 ? "Here is your updated quotation for" : "We’d love to photograph your"} <strong>${safe(q.event)}</strong>.</p>
 <div style="border-radius:14px;background:#8b284b;color:white;padding:16px 22px">Total package<br><strong style="font:30px Georgia,serif">${rupees(q.budget)}</strong></div>
 ${sections}
 <div style="padding:20px;background:#faece4;border-radius:14px;margin-top:24px"><strong>Ready to approve?</strong><br>Reply to this email or contact Roselanes by Jeev to approve this quotation or discuss changes.<br>
 <a style="color:#8b284b" href="tel:+919550044475">${phone}</a><br><a style="color:#8b284b" href="mailto:${inbox}">${inbox}</a></div>
 <p style="font:italic 21px Georgia,serif;color:#982c51">With love,<br>Petal Stories</p>
 </div></div></div>`;
}
