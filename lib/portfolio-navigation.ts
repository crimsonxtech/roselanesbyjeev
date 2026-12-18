const NAV_ITEMS = [
  { label: "Home", href: "#hero" },
  { label: "Portfolio", href: "#portfolio" },
  { label: "Testimonials", href: "#testimonials" },
  { label: "About", href: "#about" },
  { label: "Contact", href: "#contact" },
] as const;

export function portfolioNavigation(hasReviews: boolean) {
  return NAV_ITEMS.filter((item) => hasReviews || item.href !== "#testimonials");
}
