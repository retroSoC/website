// Fake data for local design review and protocol tests. Replace this fixture with
// an approved Supabase test project and inbox for hosted acceptance. Never deploy it.
import { createServer } from "node:http";
import { once } from "node:events";
import {
  createHmac,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { Buffer } from "node:buffer";

export const reviewAccount = {
  email: "casey@field-lab.example",
  password: "Fieldkit-Review-42",
};

export async function startReviewAuth(
  siteOrigin,
  { port = 0, linkLifetime = 600_000, sessionLifetime = 3600 } = {},
) {
  const key = "sb_publishable_" + randomBytes(18).toString("hex");
  const secret = randomBytes(32);
  const users = new Map(),
    tokens = new Map(),
    sessions = new Map(),
    messages = [];
  let mailFailure = 0,
    refreshCount = 0;
  function userRecord(email, password, confirmed) {
    const salt = randomBytes(16);
    return {
      public: {
        id: randomUUID(),
        email,
        aud: "authenticated",
        role: "authenticated",
        app_metadata: { provider: "email", providers: ["email"] },
        user_metadata: {},
        identities: [],
        created_at: new Date().toISOString(),
      },
      salt,
      password: scryptSync(password, salt, 32),
      confirmed,
    };
  }
  users.set(
    reviewAccount.email,
    userRecord(reviewAccount.email, reviewAccount.password, true),
  );
  function issueSession(user, sessionId = randomUUID()) {
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      aud: "authenticated",
      role: "authenticated",
      sub: user.public.id,
      email: user.public.email,
      iat: now,
      exp: now + sessionLifetime,
      session_id: sessionId,
    };
    const encode = (value) =>
      Buffer.from(JSON.stringify(value)).toString("base64url");
    const payload = encode({ alg: "HS256", typ: "JWT" }) + "." + encode(claims);
    const access =
      payload +
      "." +
      createHmac("sha256", secret).update(payload).digest("base64url");
    const refresh = randomUUID();
    sessions.set(sessionId, { access, refresh, user, expires: claims.exp });
    return {
      access_token: access,
      refresh_token: refresh,
      token_type: "bearer",
      expires_in: sessionLifetime,
      expires_at: claims.exp,
      user: user.public,
    };
  }
  function mail(email, type) {
    const token = randomUUID();
    tokens.set(token, { email, type, expires: Date.now() + linkLifetime });
    const url = new URL("/auth/callback", siteOrigin);
    url.searchParams.set("type", type);
    url.searchParams.set("token_hash", token);
    messages.push({ email, type, url: url.href });
  }
  const server = createServer(async (req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(body));
    };
    const fail = (status, code) =>
      reply(status, { code, error_code: code, msg: code });
    try {
      if (req.headers.host !== "127.0.0.1:" + server.address().port)
        return fail(403, "invalid_host");
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname === "/mailbox" && req.method === "GET") {
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "referrer-policy": "no-referrer",
          "content-security-policy":
            "default-src 'none'; frame-ancestors 'none'",
        });
        res.end(
          "<!doctype html><html lang=en><title>Mailbox</title><h1>Mailbox</h1><ul>" +
            messages
              .toReversed()
              .map(
                (m) =>
                  "<li>" +
                  m.email +
                  ' · <a href="' +
                  m.url.replaceAll("&", "&amp;") +
                  '">' +
                  (m.type === "recovery" ? "Reset password" : "Verify email") +
                  "</a></li>",
              )
              .join("") +
            "</ul></html>",
        );
        return;
      }
      if (req.headers.apikey !== key) return fail(403, "invalid_key");
      if (url.pathname.endsWith("/.well-known/jwks.json"))
        return reply(200, { keys: [] });
      const parts = [];
      let bytes = 0;
      for await (const part of req) {
        bytes += part.length;
        if (bytes > 16384) return fail(413, "too_large");
        parts.push(part);
      }
      const body = parts.length
        ? JSON.parse(Buffer.concat(parts).toString())
        : {};
      const email = String(body.email ?? "").toLowerCase();
      const user = users.get(email);
      const active = [...sessions.entries()].find(
        ([, s]) =>
          s.access === req.headers.authorization?.slice(7) &&
          s.expires > Date.now() / 1000,
      );
      switch (req.method + " " + url.pathname) {
        case "POST /auth/v1/signup":
        case "POST /auth/v1/recover": {
          if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\.example$/.test(email))
            return fail(400, "invalid_email");
          if (mailFailure)
            return fail(
              mailFailure,
              mailFailure === 429
                ? "over_email_send_rate_limit"
                : "email_delivery_failed",
            );
          if (url.pathname.endsWith("recover")) {
            if (user) mail(email, "recovery");
            return reply(200, {});
          }
          if (!user) users.set(email, userRecord(email, body.password, false));
          if (!users.get(email).confirmed) mail(email, "email");
          return reply(200, users.get(email).public);
        }
        case "POST /auth/v1/verify": {
          const record = tokens.get(body.token_hash);
          if (
            !record ||
            record.type !== body.type ||
            record.expires < Date.now()
          )
            return fail(403, "otp_expired");
          tokens.delete(body.token_hash);
          const verified = users.get(record.email);
          verified.confirmed = true;
          return reply(200, issueSession(verified));
        }
        case "POST /auth/v1/token": {
          if (url.searchParams.get("grant_type") === "refresh_token") {
            const old = [...sessions.entries()].find(
              ([, s]) => s.refresh === body.refresh_token,
            );
            if (old) refreshCount++;
            return old
              ? reply(200, issueSession(old[1].user, old[0]))
              : fail(400, "refresh_token_not_found");
          }
          if (
            !user?.confirmed ||
            !timingSafeEqual(
              user.password,
              scryptSync(body.password ?? "", user.salt, 32),
            )
          )
            return fail(400, "invalid_credentials");
          return reply(200, issueSession(user));
        }
        case "GET /auth/v1/user":
          return active
            ? reply(200, active[1].user.public)
            : fail(401, "session_not_found");
        case "PUT /auth/v1/user":
          if (!active) return fail(401, "session_not_found");
          active[1].user.password = scryptSync(
            body.password,
            active[1].user.salt,
            32,
          );
          return reply(200, active[1].user.public);
        case "POST /auth/v1/logout":
          if (active) sessions.delete(active[0]);
          return reply(200, {});
        default:
          return fail(404, "not_found");
      }
    } catch {
      return fail(400, "invalid_request");
    }
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return {
    url: "http://127.0.0.1:" + server.address().port,
    key,
    messages,
    setSessionLifetime(seconds) {
      sessionLifetime = seconds;
    },
    refreshes: () => refreshCount,
    setMailFailure(status) {
      mailFailure = status;
    },
    expireLinks() {
      for (const item of tokens.values()) item.expires = 0;
    },
    close: () =>
      server.listening
        ? new Promise((resolve) => {
            server.close(resolve);
            server.closeAllConnections();
          })
        : Promise.resolve(),
  };
}
