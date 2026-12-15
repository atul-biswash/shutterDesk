import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import authConfig from "./auth.config";
import { isAdminRole, isStaffRole, isSuperAdmin } from "@/lib/roles";

const { auth } = NextAuth(authConfig);

const PROTECTED_PREFIXES = [
  "/admin",
  "/office",
  "/photographer",
  "/account",
  "/settings",
  "/billing",
  "/platform",
];
const STAFF_ONLY_PREFIXES = ["/admin", "/office"];
const ADMIN_ONLY_PREFIXES = ["/admin/users", "/settings", "/billing"];
const SUPER_ADMIN_PREFIXES = ["/platform"];
const AUTH_PREFIXES = ["/auth", "/register"];

const matches = (path: string, prefixes: string[]) =>
  prefixes.some((p) => path === p || path.startsWith(p + "/"));

export default auth((req) => {
  const { nextUrl } = req;
  const path = nextUrl.pathname;
  const session = req.auth;
  const role = session?.user?.role;
  const isAuthed = !!session?.user?.organizationId;
  const home = isStaffRole(role) ? "/admin" : "/photographer";

  if (isAuthed && matches(path, AUTH_PREFIXES)) {
    return NextResponse.redirect(new URL(home, nextUrl));
  }

  if (!isAuthed && matches(path, PROTECTED_PREFIXES)) {
    const signInUrl = new URL("/auth/signin", nextUrl);
    signInUrl.searchParams.set("callbackUrl", path);
    return NextResponse.redirect(signInUrl);
  }

  if (!isAuthed) return NextResponse.next();

  if (matches(path, SUPER_ADMIN_PREFIXES) && !isSuperAdmin(role)) {
    return NextResponse.redirect(new URL(home, nextUrl));
  }

  if (matches(path, STAFF_ONLY_PREFIXES) && !isStaffRole(role)) {
    return NextResponse.redirect(new URL("/photographer", nextUrl));
  }

  if (matches(path, ADMIN_ONLY_PREFIXES) && !isAdminRole(role)) {
    return NextResponse.redirect(new URL(home, nextUrl));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|apple-icon|.*\\.png$|.*\\.svg$).*)"],
};
