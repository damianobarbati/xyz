import { randomBytes } from "node:crypto";
import type { Server } from "bun";
import { createMiddleware } from "hono/factory";
import { ENV } from "#api/env.ts";

type AccessLog = {
  client_ip: string;
  ident: string;
  user: string;
  timestamp: string;
  request: string;
  status: number;
  bytes: number;
  referer: string;
  user_agent: string;
  request_id: string;
  duration_ms: number;
};

type LogLine = { timestamp: string; msg?: string } & Partial<AccessLog>;

const escapeField = (value: string) => {
  const escaped = value.replace(/["\\]|\p{Cc}/gu, (character) => {
    if (character === '"' || character === "\\") {
      const quoted = `\\${character}`;
      return quoted;
    }

    const hex = character.charCodeAt(0).toString(16).padStart(2, "0");
    const escapedControl = `\\x${hex}`;
    return escapedControl;
  });

  return escaped;
};

const formatText = (line: LogLine) => {
  if (!line.request) {
    const message = `${line.timestamp} ${escapeField(line.msg ?? "")}`;
    return message;
  }

  const [method, target = "/"] = line.request.split(" ");
  const pathname = target.split("?")[0];
  const text = `${line.timestamp} ${escapeField(line.client_ip ?? "-")} ${escapeField(method)} ${escapeField(pathname)} ${line.status} ${line.duration_ms}ms id=${escapeField(line.request_id ?? "-")}`;
  return text;
};

export const writeLog = (fields: Omit<LogLine, "timestamp"> & { timestamp?: string }) => {
  const line = { ...fields, timestamp: fields.timestamp ?? new Date().toISOString() };
  const output = ENV.LOG_FORMAT === "json" ? JSON.stringify(line) : formatText(line);

  console.log(output);
};

export const log = createMiddleware<{ Bindings: Server<unknown> }>(async (context, next) => {
  const start = performance.now();
  const timestamp = new Date().toISOString();
  const request_id = randomBytes(5).toString("hex");
  const url = new URL(context.req.url);
  const address = context.env ? context.env.requestIP(context.req.raw) : null;
  const client_ip = address ? address.address : "-";
  const target = `${url.pathname}${url.search}`;

  context.header("X-Request-ID", request_id);
  await next();

  let bytes = 0;
  let logged = false;

  const log = () => {
    if (logged) return;

    logged = true;

    const fields: AccessLog = {
      client_ip,
      ident: "-",
      user: "-",
      timestamp,
      request: `${context.req.method} ${target} HTTP/1.1`,
      status: context.res.status,
      bytes,
      referer: context.req.header("referer") ?? "-",
      user_agent: context.req.header("user-agent") ?? "-",
      request_id,
      duration_ms: Math.round(performance.now() - start),
    };

    writeLog(fields);
  };

  if (!context.res.body || context.req.method === "HEAD") {
    log();
    return;
  }

  const reader = context.res.body.getReader();

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();

        if (done) {
          log();
          controller.close();
          return;
        }

        bytes += value.byteLength;
        controller.enqueue(value);
      } catch (error) {
        log();
        controller.error(error);
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } finally {
        log();
      }
    },
  });

  context.res = new Response(body, context.res);
});
