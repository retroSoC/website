import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { AuthConfig } from "./config";

export function privateResponse(response: NextResponse) {
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Referrer-Policy", "same-origin");
  return response;
}

export function requestAuth(request: NextRequest, config: AuthConfig) {
  const pending = new Map<
    string,
    { name: string; value: string; options: CookieOptions }
  >();
  const cacheHeaders = new Headers();
  const client = createServerClient(config.url, config.key, {
    cookieOptions: {
      path: "/",
      sameSite: "lax",
      secure: config.origin.startsWith("https:"),
      httpOnly: true,
    },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changes, headers) {
        for (const cookie of changes) {
          pending.set(cookie.name, cookie);
          request.cookies.set(cookie.name, cookie.value);
        }
        for (const [name, value] of Object.entries(headers ?? {}))
          cacheHeaders.set(name, value);
      },
    },
  });
  function finish(response: NextResponse) {
    privateResponse(response);
    if (request.nextUrl.pathname === "/auth/callback")
      response.headers.set("Referrer-Policy", "no-referrer");
    cacheHeaders.forEach((value, name) => response.headers.set(name, value));
    for (const cookie of pending.values())
      response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  }
  function redirect(path: string, status?: string) {
    const target = new URL(path, config.origin);
    if (status) target.searchParams.set("status", status);
    return finish(NextResponse.redirect(target, 303));
  }
  return { client, finish, redirect };
}
