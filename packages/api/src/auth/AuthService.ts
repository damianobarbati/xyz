import { createHmac } from "node:crypto";
import createDebug from "debug";
import type { AuthCodeRequest, AuthHashPasswordRequest, AuthLoginRequest, AuthRegisterRequest } from "types/Auth.ts";
import { type User, type UserRow, UserSchema } from "types/User.ts";
import AuthRepository from "#api/auth/AuthRepository.ts";
import { createAuthCrypto } from "#api/auth/authCrypto.ts";
import { ENV } from "#api/env.ts";
import { ERRORS } from "#api/errors.ts";
import MailService from "#api/mail/MailService.ts";
import UserRepository from "#api/user/UserRepository.ts";

const debug = createDebug("xyz:AuthService");
const crypto = createAuthCrypto({ secret: ENV.AUTH_SECRET });
const dummyPasswordHash = "$2b$12$O2A7XRMZqrW1FLx3oam2HuDcFNabZK0mUMmPWipR34XhXRTmukIlC";
type SessionResult = { user: User; cookie: string };
type LimitInput = { email: string; action: "send" | "attempt"; scope: "register" | "login" };

const AuthService = {
  async limit({ email, action, scope }: LimitInput) {
    const identity = createHmac("sha256", ENV.AUTH_SECRET).update(email).digest("hex");
    const key = `auth:${action}:${scope}:${identity}`;
    const count = await AuthRepository.increment({ key, seconds: 600 });
    const maximum = action === "send" ? 5 : 20;
    if (count > maximum) throw ERRORS.AUTH_RATE_LIMITED;
  },

  async hashPassword({ password }: AuthHashPasswordRequest) {
    const result = await Bun.password.hash(password, { algorithm: "bcrypt", cost: 12 });
    return result;
  },

  async authenticate({ email, password }: Pick<AuthLoginRequest, "email" | "password">) {
    const user = await UserRepository.findBy({ email });
    const passwordHash = user ? user.password_hash : dummyPasswordHash;
    const matches = await Bun.password.verify(password, passwordHash, "bcrypt");

    if (!user || !matches || user.status !== "unlocked" || user.deleted_at !== null) {
      throw ERRORS.INVALID_CREDENTIALS;
    }

    return user;
  },

  async code(params: AuthCodeRequest) {
    await AuthService.limit({ email: params.email, action: "send", scope: params.scope });

    if (params.scope === "register") {
      const existing = await UserRepository.findBy({ email: params.email });
      if (existing) throw ERRORS.EMAIL_EXISTS;

      const code = crypto.issueCode({ input: params });

      await MailService.sendCode({ email: params.email, code });
      debug("Sent code: email=%s scope=%s code=%s", params.email, params.scope, code);
      return;
    }

    const user = await AuthService.authenticate(params);
    if (!user.has_2fa) throw ERRORS.CODE_NOT_REQUIRED;

    const code = crypto.issueCode({ input: { scope: "login", email: user.email, password_hash: user.password_hash } });

    await MailService.sendCode({ email: user.email, code });
    debug("Sent code: email=%s scope=%s code=%s", user.email, params.scope, code);
  },

  async result(user: UserRow): Promise<SessionResult> {
    const result = { user: UserSchema.parse(user), cookie: crypto.issueCookie(user) };
    return result;
  },

  async register({ code, password, ...user }: AuthRegisterRequest) {
    await AuthService.limit({ email: user.email, action: "attempt", scope: "register" });

    const existing = await UserRepository.findBy({ email: user.email });
    if (existing) throw ERRORS.EMAIL_EXISTS;

    const valid = crypto.verifyCode({ input: { scope: "register", email: user.email, password }, code });
    if (!valid) throw ERRORS.INVALID_CODE;

    const password_hash = await AuthService.hashPassword({ password });
    const inserted = await UserRepository.insertIgnore({ ...user, password_hash, status: "unlocked" }, ["email"]);
    if (!inserted) throw ERRORS.EMAIL_EXISTS;

    const account = await UserRepository.getBy({ email: user.email });
    const result = await AuthService.result(account);
    return result;
  },

  async login(params: AuthLoginRequest) {
    await AuthService.limit({ email: params.email, action: "attempt", scope: "login" });

    const user = await AuthService.authenticate(params);

    if (user.has_2fa) {
      const input = { scope: "login" as const, email: user.email, password_hash: user.password_hash };

      if (params.code === null || !crypto.verifyCode({ input, code: params.code })) {
        throw ERRORS.INVALID_2FA_CODE;
      }
    }

    const result = await AuthService.result(user);
    return result;
  },

  async session({ cookie }: { cookie: string | undefined }): Promise<User | null> {
    if (cookie === undefined) return null;

    const decoded = crypto.readCookie({ cookie });
    if (!decoded) throw ERRORS.INVALID_TOKEN;

    const user = await UserRepository.findBy({ id: decoded.id });

    if (!user) {
      throw ERRORS.INVALID_TOKEN;
    }

    if (user.status !== "unlocked" || user.deleted_at !== null || !crypto.verifyCookie({ cookie, state: user })) {
      throw ERRORS.INVALID_TOKEN;
    }

    const result = UserSchema.parse(user);
    return result;
  },
};

export default AuthService;
