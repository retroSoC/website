import { sitePolicy } from "../site.ts";

export interface AuthConfig {
  url: string;
  key: string;
  origin: string;
}
function checkedOrigin(value: string | undefined, local: boolean) {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    return undefined;
  if (loopback && !local) return undefined;
  return url.protocol === "https:" ||
    (local && loopback && url.protocol === "http:")
    ? url.origin
    : undefined;
}
export function authConfig(
  env: Record<string, string | undefined> = process.env,
): AuthConfig | undefined {
  const local = !env.VERCEL_ENV && !sitePolicy(env).production;
  const url = checkedOrigin(env.SUPABASE_URL, local);
  const origin = checkedOrigin(
    env.AUTH_SITE_ORIGIN ??
      (env.VERCEL_ENV === "preview" && env.VERCEL_URL
        ? "https://" + env.VERCEL_URL
        : env.SITE_ORIGIN),
    local,
  );
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !origin || !key || !/^sb_publishable_[\w-]+$/.test(key))
    return undefined;
  const loopbackProvider =
    local &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
  const policy = sitePolicy(env);
  if (
    !loopbackProvider &&
    env.SUPABASE_PROJECT_ENV !== (policy.production ? "production" : "test")
  )
    return undefined;
  if (policy.production && policy.origin !== origin) return undefined;
  return { url, origin, key };
}
export function safeReturnPath(
  value: FormDataEntryValue | string | null | undefined,
  fallback = "/en/account",
) {
  if (typeof value !== "string" || !/^\/en(?:\/[a-zA-Z0-9-]+)*\/?$/.test(value))
    return fallback;
  return value;
}
export const authMessages: Record<string, string> = {
  sent: "Check your email for a link to continue.",
  updated: "Your password has been updated.",
  signedout: "You have signed out.",
  invalid: "Check your email address and password and try again.",
  password: "Use a password with at least eight characters.",
  expired:
    "This email link has expired or has already been used. Request a new link to continue.",
  limited: "Too many requests. Wait a moment and try again.",
  retry:
    "The account service could not complete the request. Please try again.",
  session: "Sign in to continue.",
};
