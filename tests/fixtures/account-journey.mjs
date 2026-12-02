import assert from "node:assert/strict";
import { URLSearchParams } from "node:url";
import { reviewAccount } from "./review-auth.mjs";

// Exercise the real built website against a loopback provider with fake users and mail.
export async function verifyAccountJourney(origin, provider) {
  function browser() {
    const cookies = new Map();
    return async (path, fields) => {
      const headers = {
        cookie: [...cookies.entries()].map(([k, v]) => k + "=" + v).join("; "),
      };
      if (fields) headers.origin = origin;
      const response = await fetch(new URL(path, origin), {
        method: fields ? "POST" : "GET",
        headers,
        body: fields ? new URLSearchParams(fields) : undefined,
        redirect: "manual",
        signal: AbortSignal.timeout(12000),
      });
      for (const line of response.headers.getSetCookie()) {
        const pair = line.split(";")[0],
          pos = pair.indexOf("=");
        const name = pair.slice(0, pos),
          value = pair.slice(pos + 1);
        if (!value || /max-age=0\b/i.test(line)) cookies.delete(name);
        else cookies.set(name, value);
      }
      assert.match(
        response.headers.get("cache-control") ?? "",
        /no-store/,
        path,
      );
      return response;
    };
  }
  const first = browser(),
    second = browser();
  assert.equal(
    (await first("/en/login")).headers.get("referrer-policy"),
    "same-origin",
  );
  async function redirected(response, path, status) {
    assert.ok(
      [303, 307].includes(response.status),
      path + " " + response.status,
    );
    const url = new URL(response.headers.get("location"), origin);
    assert.equal(url.origin, origin);
    assert.equal(url.pathname, path);
    if (status) assert.equal(url.searchParams.get("status"), status);
  }
  async function identity(client, email, excluded) {
    const result = await client("/en/account");
    assert.equal(result.status, 200);
    const html = await result.text();
    assert.ok(html.includes(email));
    assert.ok(!html.includes(excluded));
  }
  const email = "riley@bench.example",
    password = "Board-Review-24",
    newPassword = "Board-Review-25";
  await redirected(await first("/en/account"), "/en/login");
  await redirected(
    await first("/auth/signup", { email, password }),
    "/en/signup",
    "sent",
  );
  const link = provider.messages.at(-1).url;
  await redirected(await first(link), "/en/account");
  await identity(first, email, reviewAccount.email);
  await redirected(await second(link), "/en/signup", "expired");
  await redirected(
    await second("/auth/login", {
      ...reviewAccount,
      next: "https://elsewhere.example/",
    }),
    "/en/account",
  );
  await identity(second, reviewAccount.email, email);
  await redirected(await first("/auth/signout", {}), "/en/login", "signedout");
  await redirected(await first("/en/account"), "/en/login");
  await identity(second, reviewAccount.email, email);

  await redirected(
    await first("/auth/forgot-password", { email }),
    "/en/forgot-password",
    "sent",
  );
  provider.expireLinks();
  await redirected(
    await first(provider.messages.at(-1).url),
    "/en/forgot-password",
    "expired",
  );
  await redirected(
    await first("/auth/forgot-password", { email }),
    "/en/forgot-password",
    "sent",
  );
  await redirected(
    await first(provider.messages.at(-1).url),
    "/en/update-password",
  );
  await redirected(
    await first("/auth/update-password", { password: newPassword }),
    "/en/account",
    "updated",
  );
  await redirected(await first("/auth/signout", {}), "/en/login", "signedout");
  await redirected(
    await first("/auth/login", { email, password }),
    "/en/login",
    "invalid",
  );

  provider.setSessionLifetime(5);
  await redirected(
    await first("/auth/login", { email, password: newPassword }),
    "/en/account",
  );
  provider.setSessionLifetime(3600);
  await identity(first, email, reviewAccount.email);
  assert.ok(provider.refreshes() > 0, "The near-expiry session must refresh.");
  await identity(first, email, reviewAccount.email);
  provider.setMailFailure(429);
  await redirected(
    await first("/auth/forgot-password", { email }),
    "/en/forgot-password",
    "limited",
  );
  provider.setMailFailure(503);
  await redirected(
    await first("/auth/forgot-password", { email }),
    "/en/forgot-password",
    "retry",
  );
  provider.setMailFailure(0);
  await provider.close();
  assert.equal((await fetch(origin + "/en/chips")).status, 200);
  await redirected(await browser()("/en/account"), "/en/login");
}
