import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { streamSSE } from "hono/streaming";
import { route } from "nano-fw";
import { AssistantEventSchema, AssistantRequestSchema } from "types/Assistant.ts";

import {
  AuthCodeRequestSchema,
  AuthCodeResponseSchema,
  AuthLoginRequestSchema,
  AuthLoginResponseSchema,
  AuthMeRequestSchema,
  AuthMeResponseSchema,
  AuthRegisterRequestSchema,
  AuthRegisterResponseSchema,
  AuthSessionResponseSchema,
} from "types/Auth.ts";

import { HealthRequestSchema, HealthResponseSchema } from "types/Health.ts";
import AssistantService from "#api/assistant/AssistantService.ts";
import asyncStorage from "#api/asyncStorage.ts";
import AuthService from "#api/auth/AuthService.ts";

import { clearSessionCookie, emptySuccess, sessionCookieName, writeSessionCookie } from "#api/auth/browserSession.ts";

import { ENV } from "#api/env.ts";
import { ERRORS } from "#api/errors.ts";
import { authenticate } from "#api/middleware/authenticate.ts";

export const router = new Hono();

route(router, {
  method: "get",
  path: "/health",
  requestSchema: HealthRequestSchema,
  responseSchema: HealthResponseSchema,
  meta: { section: "Health", description: "Check API availability." },
  handler: () => true,
});

route(router, {
  method: "post",
  path: "/auth/register",
  requestSchema: AuthRegisterRequestSchema,
  responseSchema: AuthRegisterResponseSchema,
  meta: { section: "Auth", description: "Register a user." },
  handler: async (params, context) => {
    const result = await AuthService.register(params);

    writeSessionCookie({ context, cookie: result.cookie });
    return result.user;
  },
});

route(router, {
  method: "post",
  path: "/auth/login",
  requestSchema: AuthLoginRequestSchema,
  responseSchema: AuthLoginResponseSchema,
  meta: { section: "Auth", description: "Log in and set a browser session cookie." },
  handler: async (params, context) => {
    const result = await AuthService.login(params);

    writeSessionCookie({ context, cookie: result.cookie });
    return result.user;
  },
});

route(router, {
  method: "get",
  path: "/auth/me",
  requestSchema: AuthMeRequestSchema,
  responseSchema: AuthMeResponseSchema,
  meta: { section: "Auth", description: "Get the current user." },
  middlewares: [authenticate],
  handler: () => {
    const store = asyncStorage.getStore();
    if (!store?.user) throw ERRORS.INVALID_TOKEN;
    return store.user;
  },
});

route(router, {
  method: "post",
  path: "/auth/code",
  middlewares: [emptySuccess],
  requestSchema: AuthCodeRequestSchema,
  responseSchema: AuthCodeResponseSchema,
  meta: { section: "Auth", description: "Send or resend a registration or login code. Returns an empty 200 response." },
  handler: async (params) => {
    await AuthService.code(params);

    const result = null;
    return result;
  },
});

route(router, {
  method: "get",
  path: "/auth/session",
  responseSchema: AuthSessionResponseSchema,
  meta: { section: "Auth", description: "Get the current browser user, or null when no session is supplied." },
  handler: async (_params, context) => {
    if (context.req.header("Authorization") !== undefined) throw ERRORS.INVALID_TOKEN;

    const result = await AuthService.session({ cookie: getCookie(context, sessionCookieName) });
    return result;
  },
});

route(router, {
  method: "post",
  path: "/auth/logout",
  middlewares: [emptySuccess],
  responseSchema: AuthCodeResponseSchema,
  meta: { section: "Auth", description: "Clear the browser session cookie." },
  handler: (_params, context) => {
    clearSessionCookie({ context });

    const result = null;
    return result;
  },
});

route(router, {
  method: "post",
  path: "/assistant/chat",
  requestSchema: AssistantRequestSchema,
  responseMode: "raw",
  responses: {
    200: {
      description: "Assistant events",
      content: { "text/event-stream": { schema: AssistantEventSchema } },
    },
  },
  meta: {
    section: "AI Assistant",
    description: "Ask about the XYZ README on GitHub.",
  },
  middlewares: [authenticate],
  handler: async (input, context) => {
    const store = asyncStorage.getStore();
    if (!store?.user) throw ERRORS.INVALID_TOKEN;

    const userId = store.user.id;

    if (!ENV.OPENROUTER_KEY) throw ERRORS.ASSISTANT_UNAVAILABLE;

    const response = streamSSE(context, async (output) => {
      for await (const event of AssistantService.chat({ input, userId })) {
        await output.writeSSE({ data: JSON.stringify(AssistantEventSchema.parse(event)) });
      }
    });

    return response;
  },
});
