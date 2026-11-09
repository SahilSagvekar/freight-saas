import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

/**
 * First line of defence: anyone without a valid signed cookie is sent to sign in. Pages re-check against the database.
 *
 * It also sends signed-in people from the landing page straight to the app. That used to be a database lookup inside
 * the landing page itself, which forced the page to render on every visit; doing it here lets the page be static.
 */
export async function proxy(request: NextRequest) {
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (request.nextUrl.pathname === "/") {
    return session ? NextResponse.redirect(new URL("/app", request.url)) : NextResponse.next();
  }
  if (!session) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/", "/app/:path*", "/admin/:path*"] };
