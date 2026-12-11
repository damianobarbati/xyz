import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import asyncStorage from "#api/asyncStorage.ts";
import AuthService from "#api/auth/AuthService.ts";
import { sessionCookieName } from "#api/auth/browserSession.ts";
import { ERRORS } from "#api/errors.ts";

export const authenticate: MiddlewareHandler = async (context, next) => {
  const cookie = getCookie(context, sessionCookieName);
  const user = await AuthService.session({ cookie });
  if (!user) throw ERRORS.INVALID_TOKEN;

  await asyncStorage.run({ user }, next);
};
