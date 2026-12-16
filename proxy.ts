// proxy.ts
import { isPetalHost } from "./lib/studios";
import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

export function proxy(request: NextRequest) {
  // Keep the session on the parent host. No cross-subdomain cookies needed.
  const host = request.headers.get("host") ?? "";
  if (isPetalHost(host)) {
    // Next dev can collapse an absolute localhost redirect into a relative
    // URL. The dashboard Server Component performs the host change.
    return request.nextUrl.pathname === "/login"
      ? NextResponse.redirect(new URL("/dashboard", request.url))
      : NextResponse.next();
  }
  if (request.nextUrl.pathname === "/login") return NextResponse.next();
  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    const login = new URL("/login", request.url);
    if (request.nextUrl.searchParams.get("studio") === "petalstories") {
      login.searchParams.set("studio", "petalstories");
    }
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/login"],
};