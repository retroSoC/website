import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "@/lib/auth/config";
import { privateResponse, requestAuth } from "@/lib/auth/server";

export async function proxy(request: NextRequest) {
  const config = authConfig();
  if (!config)
    return privateResponse(
      new NextResponse("Account access is unavailable.", { status: 404 }),
    );
  const auth = requestAuth(request, config);
  const path = request.nextUrl.pathname;
  const protectedPage =
    path === "/en/account" || path === "/en/update-password";
  try {
    const { data } = await auth.client.auth.getClaims();
    if (protectedPage && !data?.claims.sub) {
      const target = new URL("/en/login", config.origin);
      target.searchParams.set("next", path);
      return auth.finish(NextResponse.redirect(target, 307));
    }
    return auth.finish(
      NextResponse.next({ request: { headers: request.headers } }),
    );
  } catch {
    if (protectedPage) return auth.redirect("/en/login", "retry");
    return auth.finish(
      NextResponse.next({ request: { headers: request.headers } }),
    );
  }
}
export const config = {
  matcher: [
    "/en/account",
    "/en/login",
    "/en/signup",
    "/en/forgot-password",
    "/en/update-password",
  ],
};
