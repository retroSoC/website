type Environment = Record<string, string | undefined>;

export function httpsUrl(value?: string) {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password
    ? url
    : undefined;
}

export function sitePolicy(env: Environment = process.env) {
  const stage =
    env.VERCEL_ENV ??
    env.WEBSITE_ENV ??
    (env.NODE_ENV === "production" ? "production" : "development");
  const production = stage === "production";
  const origin = httpsUrl(env.SITE_ORIGIN);
  return {
    production,
    includeFakeData: ["development", "preview", "test"].includes(stage),
    origin:
      origin && origin.href === origin.origin + "/" ? origin.origin : undefined,
  };
}

export function storeDestination(storeUrl?: string, destination?: string) {
  const store = httpsUrl(storeUrl);
  const url = httpsUrl(destination);
  if (
    !store ||
    !url ||
    url.origin !== store.origin ||
    [...url.searchParams.keys()].some((key) =>
      /token|email|password|session|order|customer/i.test(key),
    )
  )
    return undefined;
  return url.href;
}

export function storeSettings(env: Environment = process.env) {
  return {
    url: storeDestination(env.STORE_URL, env.STORE_URL),
    support: env.STORE_SUPPORT_URL
      ? storeDestination(env.STORE_URL, env.STORE_SUPPORT_URL)
      : undefined,
  };
}
