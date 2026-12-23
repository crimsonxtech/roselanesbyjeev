export const portfolioTabs = {
  home: "Home",
  gallery: "Photos",
  testimonials: "Testimonials",
  about: "About",
  contact: "Contact",
  quote: "Quote",
};
export function consoleUrl(petal: boolean, section: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams({ section, ...params });
  if (petal) query.set("studio", "petalstories");
  return "/dashboard?" + query;
}
