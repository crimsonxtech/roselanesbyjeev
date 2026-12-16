import { AsyncLocalStorage } from "node:async_hooks";
import { isPetalHost } from "./studios";

// Keep the selected schema, object keys and email identity together for the
// lifetime of a request, including asynchronous image processing and transactions.
const studio = new AsyncLocalStorage<boolean>();
export function withStudio<T>(petal: boolean, work: () => T) {
  return studio.run(petal, work);
}

export function isPetal() {
  const value = studio.getStore();
  if (value === undefined) throw new Error("Missing studio context");
  return value;
}

export function studioPrefix(parent: string) {
  return isPetal() ? "petalstories" : parent;
}

export function studioRoute<A extends unknown[], R>(
  handler: (request: Request, ...args: A) => Promise<R>,
  dashboard = false,
) {
  return async (request: Request, ...args: A) => {
    const petal = dashboard
      ? new URL(request.url).searchParams.get("studio") === "petalstories"
      : isPetalHost(request.headers.get("host"));
    return withStudio(petal, () => handler(request, ...args));
  };
}
