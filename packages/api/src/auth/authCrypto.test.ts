import { describe, it } from "bun:test";
import assert from "node:assert/strict";
import { createAuthCrypto } from "#api/auth/authCrypto.ts";

const crypto = createAuthCrypto({ secret: " test secret " });
const input = { scope: "register" as const, email: "auth@test.com", password: "test-password" };
const state = { id: "019b0e8e-8400-7000-8000-000000000001", email: input.email, password_hash: "fixed-hash" };
const minute = 30000000;

describe("email code", () => {
  it("matches fixed fixtures and preserves leading zeros", () => {
    assert.deepEqual(
      [crypto.issueCode({ input, minute }), crypto.issueCode({ input, minute: 30000011 })],
      ["28479", "05400"],
    );
  });

  it("accepts current minute and offset nine, but rejects offset ten", () => {
    const code = crypto.issueCode({ input, minute });
    const results = [0, 9, 10].map((offset) => crypto.verifyCode({ input, code, minute: minute + offset }));

    assert.deepEqual(results, [true, true, false]);
  });

  it("binds scope, address, credential and exact secret", () => {
    const code = crypto.issueCode({ input, minute });

    assert.deepEqual(
      [
        crypto.verifyCode({ input: { ...input, email: "other@test.com" }, code, minute }),
        crypto.verifyCode({ input: { ...input, password: "other-password" }, code, minute }),
        crypto.verifyCode({
          input: { scope: "login", email: input.email, password_hash: input.password },
          code,
          minute,
        }),
        createAuthCrypto({ secret: "test secret" }).verifyCode({ input, code, minute }),
      ],
      [false, false, false, false],
    );
  });
});

describe("browser cookie", () => {
  it("matches fixed UUIDv7 cookie fixture", () => {
    assert.equal(crypto.issueCookie(state), "AZsOjoQAcACAAAAAAAAAATkuBWHe3eckr07mTvWEY1c");
  });

  for (const id of [state.id, "550e8400-e29b-41d4-a716-446655440000"]) {
    it(`round trips ${id}`, () => {
      const account = { ...state, id };
      const cookie = crypto.issueCookie(account);

      assert.deepEqual(
        { valid: crypto.verifyCookie({ cookie, state: account }), length: cookie.length },
        { valid: true, length: 43 },
      );
    });
  }

  it("rejects changed credentials and tampered tags", () => {
    const cookie = crypto.issueCookie(state);

    assert.deepEqual(
      [
        crypto.verifyCookie({ cookie, state: { ...state, email: "other@test.com" } }),
        crypto.verifyCookie({ cookie, state: { ...state, password_hash: "new-hash" } }),
        crypto.verifyCookie({ cookie: `${cookie.slice(0, -3)}AAA`, state }),
      ],
      [false, false, false],
    );
  });

  it("rejects padding, noncanonical encoding, invalid variants and unsupported versions", () => {
    const cookie = crypto.issueCookie(state);

    const values = [
      `${cookie}=`,
      `${cookie.slice(0, -1)}d`,
      "invalid",
      crypto.issueCookie({ ...state, id: state.id.replace("-8000-", "-0000-") }),
      crypto.issueCookie({ ...state, id: state.id.replace("-7000-", "-1000-") }),
    ];

    assert.deepEqual(
      values.map((value) => crypto.readCookie({ cookie: value })),
      values.map(() => null),
    );
  });
});
