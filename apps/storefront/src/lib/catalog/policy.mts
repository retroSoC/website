type Environment = Readonly<Record<string, string | undefined>>;

type Policy =
  | { state: "off" }
  | { state: "blocked"; keys: string[] }
  | { state: "ready"; namespace: string };

// These bindings or credentials can give a commerce client access to external state.
const writeBindings = [
  /(?:^|_)(?:DATABASE_URL|DIRECT_URL|DB_URL|DATABASE_CONNECTION_STRING|DB_PASSWORD)(?:_|$)/i,
  /^(?:PG(?:HOST|PORT|USER|PASSWORD|DATABASE)|POSTGRES(?:QL)?_(?:URL.*|HOST|USER|PASSWORD|DATABASE|CONNECTION_STRING))$/i,
  /(?:^|_)(?:REDIS|KV)_(?:.*URL.*|.*TOKEN.*|HOST|PASSWORD|CONNECTION_STRING)$/i,
  /^(?:MEDUSA|WEB)_INTERNAL_URL$/i,
  /(?:^|_)SUPABASE_(?:DB_(?:HOST|URL|PASSWORD)|SECRET_KEY.*|SERVICE_ROLE.*|S3_.*)$/i,
  /(?:^|_)(?:AWS|S3)_(?:ACCESS_KEY.*|SECRET.*|SESSION_TOKEN)$/i,
  /(?:^|_)(?:STRIPE|PAYPAL|ADYEN|PAYMENT)_(?:.*SECRET.*|.*API_KEY|.*TOKEN)$/i,
  /^(?:(?:MEDUSA_)?(?:JWT_SECRET|COOKIE_SECRET)|MEDUSA_(?:SECRET_KEY|ADMIN_(?:TOKEN|API_KEY)))$/i,
];

export function fixturePolicy(env: Environment): Policy {
  if (env.CATALOG_MODE !== "fixture") return { state: "off" };

  const keys = Object.keys(env).filter(
    (key) => env[key] && writeBindings.some((pattern) => pattern.test(key)),
  );
  const local = env.APP_ENV === "development";
  const preview = env.APP_ENV === "preview";
  if (!local && !preview) keys.push("APP_ENV");
  if (preview && env.VERCEL_ENV !== "preview") keys.push("VERCEL_ENV");
  if (
    local &&
    (env.VERCEL || env.VERCEL_ENV || env.VERCEL_TARGET_ENV) &&
    env.VERCEL_ENV !== "development"
  )
    keys.push("VERCEL_ENV");
  if (env.VERCEL_TARGET_ENV && env.VERCEL_TARGET_ENV !== env.APP_ENV)
    keys.push("VERCEL_TARGET_ENV");

  const namespace = env.FIXTURE_NAMESPACE ?? "";
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(namespace))
    keys.push("FIXTURE_NAMESPACE");
  return keys.length
    ? { state: "blocked", keys: keys.sort() }
    : { state: "ready", namespace };
}

export function openFixture<T>(
  env: Environment,
  initialize: (namespace: string) => T,
): T | null {
  const policy = fixturePolicy(env);
  return policy.state === "ready" ? initialize(policy.namespace) : null;
}
