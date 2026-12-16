import { isPetal } from "./studio-server";

export function sender() {
  if (!isPetal()) return "Roselanes by Jeev <contact@roselanesbyjeev.in>";
  const address = process.env.PETAL_FROM_EMAIL?.trim() || "contact@roselanesbyjeev.in";
  return `Petal Stories <${address}>`;
}

export function studioSubject(subject: string) {
  return isPetal() ? `Petal Stories · ${subject}` : subject;
}

const colors: Record<string, string> = {
  "#831132": "#ad3152", "#5c0c24": "#8b2947", "#3f0a18": "#5e2838",
  "#2b0510": "#532539", "#d2b885": "#ffd7bd", "#eeddb8": "#ffe5cc",
  "#f7ede0": "#f9e2d5", "#fdf8f2": "#fff6f0", "#8a6d58": "#845260",
};

// Only transform literal template segments. Never rewrite client names,
// addresses, notes or other interpolated values.
export function studioEmail(parts: TemplateStringsArray, ...values: unknown[]) {
  const petal = isPetal();
  return parts.map((part, index) => {
    const html = petal ? part
      .replace(/Roselanes by Jeev/gi, "Petal Stories")
      .replace(/Lux(?:é|ury) wedding (?:and lifestyle )?photography/gi, "Maternity, newborn &amp; family photography")
      .replaceAll("your wedding celebrations", "your family session")
      .replace(/#[a-f0-9]{6}/gi, hex => colors[hex] ?? hex)
      .replaceAll("rgba(131,17,50,", "rgba(173,49,82,") : part;
    return html + (index < values.length ? String(values[index]) : "");
  }).join("");
}
