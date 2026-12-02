import Link from "next/link";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { authConfig, authMessages, safeReturnPath } from "@/lib/auth/config";

const forms = {
  login: {
    title: "Sign in",
    description: "Access your website account.",
    button: "Sign in",
  },
  signup: {
    title: "Create an account",
    description: "Register with your email address.",
    button: "Create account",
  },
  "forgot-password": {
    title: "Reset your password",
    description: "Receive a password reset link by email.",
    button: "Send reset link",
  },
  "update-password": {
    title: "Set a new password",
    description: "Choose a password with at least eight characters.",
    button: "Save password",
  },
} as const;
export type AccountScreenName = keyof typeof forms | "account";
type Query = Promise<Record<string, string | string[] | undefined>>;
export async function AccountScreen({
  screen,
  searchParams,
}: {
  screen: AccountScreenName;
  searchParams: Query;
}) {
  const cfg = authConfig();
  if (!cfg) notFound();
  const query = await searchParams;
  const status =
    typeof query.status === "string" &&
    Object.hasOwn(authMessages, query.status)
      ? authMessages[query.status]
      : undefined;
  const next = safeReturnPath(
    typeof query.next === "string" ? query.next : undefined,
  );
  let identity;
  if (screen === "account" || screen === "update-password") {
    const jar = await cookies();
    // Proxy owns refresh writes and forwards its updated cookies to this request.
    const client = createServerClient(cfg.url, cfg.key, {
      cookies: { getAll: () => jar.getAll(), setAll: () => {} },
    });
    try {
      identity = (await client.auth.getClaims()).data?.claims;
    } catch {
      redirect("/en/login?status=retry");
    }
    if (!identity?.sub) redirect("/en/login?next=/en/" + screen);
  }
  if (screen === "account" && identity)
    return (
      <main
        id="content-start"
        tabIndex={-1}
        className="site-shell account-panel"
      >
        <h1>Your account</h1>
        {status && <p role="status">{status}</p>}
        <dl className="spec-list">
          <div>
            <dt>Email</dt>
            <dd>{identity.email}</dd>
          </div>
          <div>
            <dt>Website identity</dt>
            <dd>{identity.sub}</dd>
          </div>
        </dl>
        <Link className="text-action" href="/en/update-password">
          Change password
        </Link>
        <form action="/auth/signout" method="post">
          <button className="form-button">Sign out</button>
        </form>
      </main>
    );
  if (screen === "account") notFound();
  const form = forms[screen];
  return (
    <main id="content-start" tabIndex={-1} className="site-shell account-panel">
      <h1>{form.title}</h1>
      <p>{form.description}</p>
      {status && (
        <p className="form-status" role="status">
          {status}
        </p>
      )}
      <form action={"/auth/" + screen} method="post">
        <input type="hidden" name="next" value={next} />
        {screen !== "update-password" && (
          <label>
            Email address
            <input type="email" name="email" autoComplete="email" required />
          </label>
        )}
        {screen !== "forgot-password" && (
          <label>
            {screen === "update-password" ? "New password" : "Password"}
            <input
              type="password"
              name="password"
              autoComplete={
                screen === "login" ? "current-password" : "new-password"
              }
              minLength={screen === "login" ? undefined : 8}
              required
            />
          </label>
        )}
        <button className="form-button">{form.button}</button>
      </form>
      <nav aria-label="Account options">
        {screen === "login" ? (
          <>
            <Link href="/en/forgot-password">Forgot your password?</Link>
            <Link href="/en/signup">Create an account</Link>
          </>
        ) : (
          <Link href="/en/login">Return to sign in</Link>
        )}
      </nav>
    </main>
  );
}
