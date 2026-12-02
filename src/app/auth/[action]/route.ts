import { NextResponse, type NextRequest } from "next/server";
import { authConfig, safeReturnPath } from "@/lib/auth/config";
import { privateResponse, requestAuth } from "@/lib/auth/server";
function errorStatus(
  error: { status?: number; code?: string },
  fallback: string,
) {
  if (error.status === 429) return "limited";
  if (!error.status || error.status >= 500) return "retry";
  return fallback;
}
type Context = RouteContext<"/auth/[action]">;
export async function GET(request: NextRequest, { params }: Context) {
  const cfg = authConfig();
  if (!cfg || (await params).action !== "callback")
    return privateResponse(new NextResponse(null, { status: 404 }));
  const auth = requestAuth(request, cfg),
    query = request.nextUrl.searchParams;
  const type = query.get("type"),
    token = query.get("token_hash");
  const retry = type === "recovery" ? "/en/forgot-password" : "/en/signup";
  if (!token || (type !== "email" && type !== "recovery" && type !== "signup"))
    return auth.redirect(retry, "expired");
  try {
    const { error } = await auth.client.auth.verifyOtp({
      type,
      token_hash: token,
    });
    if (error) return auth.redirect(retry, errorStatus(error, "expired"));
    return auth.redirect(
      type === "recovery"
        ? "/en/update-password"
        : safeReturnPath(query.get("next")),
    );
  } catch {
    return auth.redirect(retry, "retry");
  }
}
export async function POST(request: NextRequest, { params }: Context) {
  const action = (await params).action;
  const cfg = authConfig();
  if (
    !cfg ||
    ![
      "signup",
      "login",
      "forgot-password",
      "update-password",
      "signout",
    ].includes(action)
  )
    return privateResponse(new NextResponse(null, { status: 404 }));
  if (request.headers.get("origin") !== cfg.origin)
    return privateResponse(new NextResponse(null, { status: 403 }));
  const auth = requestAuth(request, cfg);
  const formPath = action === "signout" ? "/en/account" : "/en/" + action;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return privateResponse(new NextResponse(null, { status: 400 }));
  }
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const next = safeReturnPath(form.get("next"));
  const callback = cfg.origin + "/auth/callback";
  try {
    if (action === "signout") {
      const { error } = await auth.client.auth.signOut({ scope: "local" });
      return error
        ? auth.redirect(formPath, errorStatus(error, "retry"))
        : auth.redirect("/en/login", "signedout");
    }
    if (action === "update-password") {
      const { data, error: identityError } = await auth.client.auth.getUser();
      if (identityError || !data.user)
        return auth.redirect("/en/login", "session");
      if (password.length < 8) return auth.redirect(formPath, "password");
      const { error } = await auth.client.auth.updateUser({ password });
      return error
        ? auth.redirect(formPath, errorStatus(error, "password"))
        : auth.redirect("/en/account", "updated");
    }
    if (!email || !email.includes("@"))
      return auth.redirect(formPath, "invalid");
    if (action === "forgot-password") {
      const { error } = await auth.client.auth.resetPasswordForEmail(email, {
        redirectTo: callback,
      });
      return auth.redirect(
        formPath,
        error ? errorStatus(error, "retry") : "sent",
      );
    }
    if (action === "signup") {
      if (password.length < 8) return auth.redirect(formPath, "password");
      const { error } = await auth.client.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: callback },
      });
      return auth.redirect(
        formPath,
        error ? errorStatus(error, "invalid") : "sent",
      );
    }
    const { error } = await auth.client.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      const login = new URL("/en/login", cfg.origin);
      login.searchParams.set("next", next);
      login.searchParams.set("status", errorStatus(error, "invalid"));
      return auth.finish(NextResponse.redirect(login, 303));
    }
    return auth.redirect(next);
  } catch {
    return auth.redirect(formPath, "retry");
  }
}
