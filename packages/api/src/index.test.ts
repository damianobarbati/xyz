import { describe, it, spyOn } from "bun:test";
import assert from "node:assert/strict";
import { registrationInput } from "#api/auth/authTest.ts";
import { app, startServer } from "#api/index.ts";
import MailService from "#api/mail/MailService.ts";
import { randomTestEmail } from "#api/test/testing.ts";
import UserRepository from "#api/user/UserRepository.ts";

const post = async ({ path, body }: { path: string; body: unknown }) => {
  const result = await app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  return result;
};

describe("index.ts", () => {
  describe("startServer", () => {
    it("serves health on a temporary port", async () => {
      const server = startServer({ port: 0 });

      try {
        const response = await fetch(`http://127.0.0.1:${server.port}/health`);

        assert.deepEqual(
          {
            status: response.status,
            body: await response.json(),
            hasRequestId: response.headers.has("X-Request-ID"),
          },
          { status: 200, body: true, hasRequestId: true },
        );
      } finally {
        await server.stop(true);
      }
    });
  });

  it("requires a session for protected routes", async () => {
    const response = await app.request("/auth/me");

    assert.partialDeepStrictEqual(
      { status: response.status, body: await response.json() },
      { status: 401, body: { code: "INVALID_TOKEN" } },
    );
  });

  describe("public routes", () => {
    it("returns a null session to guests", async () => {
      const response = await app.request("/auth/session");

      assert.deepEqual({ status: response.status, body: await response.json() }, { status: 200, body: null });
    });

    it("returns 401 for a supplied invalid cookie", async () => {
      const response = await app.request("/auth/session", { headers: { Cookie: "session=invalid" } });

      assert.deepEqual(
        { status: response.status, code: (await response.json()).code },
        { status: 401, code: "INVALID_TOKEN" },
      );
    });

    for (const origin of ["https://unrelated.example", "http://localhost:9000", "null"]) {
      it(`allows credentialed requests and preflight from ${origin}`, async () => {
        const response = await app.request("/auth/logout", {
          method: "POST",
          headers: { Origin: origin, "Sec-Fetch-Site": "cross-site" },
        });

        const preflight = await app.request("/auth/logout", {
          method: "OPTIONS",
          headers: {
            Origin: origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
          },
        });

        assert.deepEqual(
          {
            status: response.status,
            origin: response.headers.get("Access-Control-Allow-Origin"),
            credentials: response.headers.get("Access-Control-Allow-Credentials"),
            preflightStatus: preflight.status,
            preflightOrigin: preflight.headers.get("Access-Control-Allow-Origin"),
            preflightCredentials: preflight.headers.get("Access-Control-Allow-Credentials"),
          },
          {
            status: 200,
            origin,
            credentials: "true",
            preflightStatus: 204,
            preflightOrigin: origin,
            preflightCredentials: "true",
          },
        );
      });
    }

    it("accepts cross-site mutations without an Origin header", async () => {
      const response = await app.request("/auth/logout", {
        method: "POST",
        headers: { "Sec-Fetch-Site": "cross-site" },
      });

      assert.equal(response.status, 200);
    });
  });

  describe("browser auth endpoints", () => {
    it("sends a code, confirms registration, reads the session and clears the cookie", async () => {
      const input = { email: randomTestEmail(), name: "Route User", password: "test-password" };
      const mail = spyOn(MailService, "sendCode").mockResolvedValue(undefined);

      try {
        const send = await post({ path: "/auth/code", body: { ...input, scope: "register" } });

        assert.deepEqual(
          {
            status: send.status,
            body: await send.text(),
            cookie: send.headers.get("Set-Cookie"),
            account: await UserRepository.findBy({ email: input.email }),
          },
          { status: 200, body: "", cookie: null, account: null },
        );

        const code = mail.mock.calls[0][0].code;
        const registration = await post({ path: "/auth/register", body: { ...input, code } });
        const user = await registration.json();
        const cookieHeader = registration.headers.get("Set-Cookie") ?? "";

        assert.equal(registration.status, 200);
        assert.match(cookieHeader, /^session=[A-Za-z0-9_-]{43};/);
        assert.match(cookieHeader, /HttpOnly/i);
        assert.match(cookieHeader, /SameSite=Lax/i);
        assert.match(cookieHeader, /Max-Age=2592000/i);

        const cookie = cookieHeader.split(";")[0];
        const session = await app.request("/auth/session", { headers: { Cookie: cookie } });

        assert.deepEqual(await session.json(), user);
        assert.deepEqual(Object.keys(user).sort(), ["email", "id", "name"]);

        const logout = await post({ path: "/auth/logout", body: {} });

        assert.deepEqual(
          {
            status: logout.status,
            body: await logout.text(),
            cleared: /Max-Age=0/.test(logout.headers.get("Set-Cookie") ?? ""),
          },
          { status: 200, body: "", cleared: true },
        );
      } finally {
        mail.mockRestore();
      }
    });

    it("requires a code field and authenticates before returning CODE_NOT_REQUIRED", async () => {
      const input = registrationInput({ email: randomTestEmail(), name: "Route User", password: "test-password" });

      await post({ path: "/auth/register", body: input });

      const responses = [
        await post({ path: "/auth/login", body: { email: input.email, password: input.password } }),
        await post({ path: "/auth/code", body: { ...input, scope: "login", password: "wrong-password" } }),
        await post({ path: "/auth/code", body: { ...input, scope: "login" } }),
        await post({ path: "/auth/login", body: { ...input, code: null } }),
      ];

      assert.deepEqual(
        responses.map((response) => response.status),
        [400, 401, 409, 200],
      );

      assert.equal((await responses[2].json()).code, "CODE_NOT_REQUIRED");

      assert.equal(
        responses.slice(0, 3).every((response) => !response.headers.has("Set-Cookie")),
        true,
      );

      assert.match(responses[3].headers.get("Set-Cookie") ?? "", /^session=/);
    });

    it("rejects a malformed registration code", async () => {
      const response = await post({
        path: "/auth/register",
        body: { email: randomTestEmail(), name: "Route User", password: "test-password", code: "abcde" },
      });

      assert.equal(response.status, 400);
    });
  });
});
