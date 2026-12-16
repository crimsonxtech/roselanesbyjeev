// Studio switches use full navigations. Each tab and its uploads stay bound
// to its own studio without a shared mutable cookie.
export function dashboardPetal() {
  return new URLSearchParams(window.location.search).get("studio") === "petalstories";
}

export function dashboardFetch(path: string, init?: RequestInit) {
  const url = new URL(path, window.location.origin);
  if (dashboardPetal()) url.searchParams.set("studio", "petalstories");
  return fetch(url, init);
}
