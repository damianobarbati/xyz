import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { ENV } from "#api/env.ts";

export const sessionCookieName = "session";

export const sessionOptions = ({ siteUrl, appEnv }: { siteUrl: string; appEnv: string }) => {
  const site = new URL(siteUrl);

  const result = {
    domain: site.hostname === "localhost" ? undefined : site.hostname,
    path: "/",
    httpOnly: true,
    sameSite: "Lax" as const,
    secure: appEnv === "production" || site.protocol === "https:",
  };

  return result;
};

const cookieOptions = sessionOptions({ siteUrl: ENV.WEB_URL, appEnv: ENV.APP_ENV });

export const writeSessionCookie = ({ context, cookie }: { context: Context; cookie: string }) => {
  setCookie(context, sessionCookieName, cookie, { ...cookieOptions, maxAge: 60 * 60 * 24 * 30 });
};

export const clearSessionCookie = ({ context }: { context: Context }) => {
  deleteCookie(context, sessionCookieName, cookieOptions);
};

export const emptySuccess: MiddlewareHandler = async (context, next) => {
  await next();

  if (context.res.status === 200) {
    context.res = new Response(null, { status: 200, headers: context.res.headers });
    context.res.headers.delete("Content-Type");
  }
};
