import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const protectedPrefixes = ["/dashboard", "/sessions", "/session"];
const guestOnlyPrefixes = ["/login", "/register"];
const tokenCookie = "findai_token";

export function middleware(request: NextRequest) {
    const token = request.cookies.get(tokenCookie)?.value;
    const { pathname } = request.nextUrl;

    const isProtectedRoute = protectedPrefixes.some((prefix) =>
        pathname.startsWith(prefix),
    );
    const isGuestOnlyRoute = guestOnlyPrefixes.some((prefix) =>
        pathname.startsWith(prefix),
    );

    if (!token && isProtectedRoute) {
        return NextResponse.redirect(new URL("/login", request.url));
    }

    if (token && isGuestOnlyRoute) {
        return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    return NextResponse.next();
}

export const config = {
    matcher: [
        "/dashboard/:path*",
        "/sessions/:path*",
        "/session/:path*",
        "/login",
        "/register",
    ],
};
