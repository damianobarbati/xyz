import { describe, it, spyOn } from "bun:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import AuthService from "#api/auth/AuthService.ts";
import { registrationInput } from "#api/auth/authTest.ts";
import MailService from "#api/mail/MailService.ts";
import { randomTestEmail } from "#api/test/testing.ts";
import UserRepository from "#api/user/UserRepository.ts";

const fixture = () => {
  const result = registrationInput({ email: randomTestEmail(), name: "Test User", password: "test-password" });
  return result;
};

describe("AuthService", () => {
  it("uses bcrypt cost 12 and a fresh salt", async () => {
    const first = await AuthService.hashPassword({ password: "test-password" });
    const second = await AuthService.hashPassword({ password: "test-password" });

    assert.deepEqual(
      {
        cost: bcrypt.getRounds(first),
        different: first !== second,
        matches: await bcrypt.compare("test-password", first),
      },
      { cost: 12, different: true, matches: true },
    );
  });

  for (const password of ["test-password", "  padded-password  ", "é".repeat(36)]) {
    it(`authenticates an existing bcrypt hash with ${Buffer.byteLength(password)} password bytes`, async () => {
      const input = fixture();
      const account = await AuthService.register(input);
      const password_hash = await bcrypt.hash(password, 12);

      await UserRepository.update(account.user.id, { password_hash });

      const result = await AuthService.authenticate({ email: input.email, password });

      assert.equal(result.id, account.user.id);

      await assert.rejects(AuthService.authenticate({ email: input.email, password: "wrong-password" }), {
        code: "INVALID_CREDENTIALS",
      });
    });
  }

  it("rejects credentials for an unknown account", async () => {
    await assert.rejects(AuthService.authenticate({ email: randomTestEmail(), password: "test-password" }), {
      code: "INVALID_CREDENTIALS",
    });
  });

  it("sends and resends codes without creating an account", async () => {
    const input = fixture();
    const mail = spyOn(MailService, "sendCode").mockResolvedValue(undefined);

    try {
      await AuthService.code({ ...input, scope: "register" });
      await AuthService.code({ ...input, scope: "register" });

      assert.deepEqual(
        { calls: mail.mock.calls, account: await UserRepository.findBy({ email: input.email }) },
        {
          calls: [[{ email: input.email, code: input.code }], [{ email: input.email, code: input.code }]],
          account: null,
        },
      );
    } finally {
      mail.mockRestore();
    }
  });

  it("rejects a changed registration password without creating an account", async () => {
    const input = fixture();

    await assert.rejects(AuthService.register({ ...input, password: "changed-password" }), { code: "INVALID_CODE" });
    assert.equal(await UserRepository.findBy({ email: input.email }), null);
  });

  it("allows only one concurrent registration for an email", async () => {
    const input = fixture();

    const results = await Promise.allSettled([AuthService.register(input), AuthService.register(input)]);
    const failures = results.filter((result) => result.status === "rejected");

    assert.deepEqual(
      {
        successes: results.filter((result) => result.status === "fulfilled").length,
        errors: failures.map((result) => result.reason.code),
      },
      { successes: 1, errors: ["EMAIL_EXISTS"] },
    );
  });

  it("rejects locked accounts and permits login after unlocking", async () => {
    const input = fixture();
    const account = await AuthService.register(input);

    await UserRepository.update(account.user.id, { status: "locked" });
    await assert.rejects(AuthService.login({ ...input, code: null }), { code: "INVALID_CREDENTIALS" });
    await assert.rejects(AuthService.session({ cookie: account.cookie }), { code: "INVALID_TOKEN" });
    await UserRepository.update(account.user.id, { status: "unlocked" });

    const result = await AuthService.login({ ...input, code: null });

    assert.deepEqual(result.user, account.user);
  });

  it("requires the current login code with 2FA enabled", async () => {
    const input = fixture();
    const account = await AuthService.register(input);

    await UserRepository.update(account.user.id, { has_2fa: true });

    const mail = spyOn(MailService, "sendCode").mockResolvedValue(undefined);

    try {
      await AuthService.code({ ...input, scope: "login" });

      const code = mail.mock.calls[0][0].code;

      await assert.rejects(AuthService.login({ ...input, code: null }), { code: "INVALID_2FA_CODE" });
      await assert.rejects(AuthService.login(input), { code: "INVALID_2FA_CODE" });
      assert.deepEqual((await AuthService.login({ ...input, code })).user, account.user);
    } finally {
      mail.mockRestore();
    }
  });

  for (const patch of [
    { deleted_at: new Date().toISOString() },
    { password_hash: "changed-hash" },
    { email: "other@test.com" },
  ]) {
    it(`rejects a session after account state changes: ${Object.keys(patch)[0]}`, async () => {
      const account = await AuthService.register(fixture());

      await UserRepository.update(account.user.id, patch);
      await assert.rejects(AuthService.session({ cookie: account.cookie }), { code: "INVALID_TOKEN" });
    });
  }

  it("enforces send and attempt quotas", async () => {
    const email = randomTestEmail();

    for (let index = 0; index < 5; index++) await AuthService.limit({ email, scope: "register", action: "send" });

    await assert.rejects(AuthService.limit({ email, scope: "register", action: "send" }), {
      code: "AUTH_RATE_LIMITED",
    });

    for (let index = 0; index < 20; index++) await AuthService.limit({ email, scope: "register", action: "attempt" });

    await assert.rejects(AuthService.limit({ email, scope: "register", action: "attempt" }), {
      code: "AUTH_RATE_LIMITED",
    });
  });
});
