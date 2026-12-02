export function indexableOrigin(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const stage = env.VERCEL_ENV ?? env.WEBSITE_ENV ?? env.NODE_ENV;
  if (
    stage !== "production" ||
    !env.SITE_ORIGIN ||
    !URL.canParse(env.SITE_ORIGIN)
  )
    return undefined;

  const url = new URL(env.SITE_ORIGIN);
  if (url.protocol === "https:" && url.href === url.origin + "/")
    return url.origin;
}
