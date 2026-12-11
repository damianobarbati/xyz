import { describe, it } from "bun:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import { clearSessionCookie, sessionOptions, writeSessionCookie } from "#api/auth/browserSession.ts";

describe("browser session boundary", () => {
  it("uses the site domain and secure cookies in production", () => {
    assert.deepEqual(sessionOptions({ siteUrl: "http://example.com", appEnv: "production" }), {
      domain: "example.com",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
      secure: true,
    });
  });

  it("uses secure cookies for HTTPS staging", () => {
    assert.equal(sessionOptions({ siteUrl: "https://staging.example.com", appEnv: "staging" }).secure, true);
  });

  it("omits a cookie domain for local development", () => {
    assert.equal(sessionOptions({ siteUrl: "http://localhost:3000", appEnv: "local" }).domain, undefined);
  });

  it("clears cookies with the same scope as issuance", async () => {
    const app = new Hono();

    app.get("/set", (context) => {
      writeSessionCookie({ context, cookie: "value" });

      const result = context.text("ok");
      return result;
    });

    app.get("/clear", (context) => {
      clearSessionCookie({ context });

      const result = context.text("ok");
      return result;
    });

    const set = await app.request("/set");
    const clear = await app.request("/clear");

    const issued = (set.headers.get("Set-Cookie") ?? "")
      .split("; ")
      .filter((value) => !value.startsWith("session=") && !value.startsWith("Max-Age="));

    const cleared = (clear.headers.get("Set-Cookie") ?? "")
      .split("; ")
      .filter((value) => !value.startsWith("session=") && !value.startsWith("Max-Age="));

    assert.deepEqual(cleared, issued);
  });
});
