import assert from "node:assert/strict";
import z from "zod";
import { ENV } from "../env.ts";
import { waitFor } from "../testing.ts";

const messagesSchema = z.object({ messages: z.array(z.object({ ID: z.string() })) });
const messageSchema = z.object({ Text: z.string() });

export const checkLocalMail = () => {
  const smtp = new URL(ENV.SMTP_URI);

  assert.ok(["smtp:", "smtps:"].includes(smtp.protocol) && smtp.hostname === "localhost");
  return smtp;
};

const readMail = async ({ path }: { path: string }) => {
  const smtp = checkLocalMail();

  const url = new URL(path, `http://${smtp.hostname}:8025`);

  assert.equal(url.hostname, "localhost");

  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(2000) });

  assert.equal(response.status, 200);

  const body: unknown = await response.json();
  return body;
};

export const readMailCode = async ({ email }: { email: string }) => {
  let code = "";

  await waitFor({
    timeout: 5000,
    check: async () => {
      const query = encodeURIComponent(`to:${email}`);
      const result = messagesSchema.parse(await readMail({ path: `/api/v1/search?query=${query}` }));
      const message = result.messages[0];

      assert.ok(message, `No code email received for ${email}`);

      const body = messageSchema.parse(await readMail({ path: `/api/v1/message/${encodeURIComponent(message.ID)}` }));
      const match = body.Text.match(/\b\d{5}\b/);

      assert.ok(match, "Email contains no five-digit code");
      code = match[0];
    },
  });

  return code;
};
