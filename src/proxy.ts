import { NextResponse, type NextRequest } from "next/server";

/**
 * Fast first gate: no session cookie on a protected area → sign-in page.
 * Real authorisation (role, client status, ownership) happens on the server for every page and action.
 */
export function proxy(request: NextRequest) {
  const hasSession = Boolean(request.cookies.get("wkb_session")?.value);
  if (!hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (request.nextUrl.pathname !== "/") url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/portal/:path*", "/account-status"],
};
