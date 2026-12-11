import { afterEach, beforeEach, describe, it, spyOn } from "bun:test";
import assert from "node:assert/strict";

import { AssistantEventSchema, type AssistantRequest } from "types/Assistant.ts";

import { redis } from "#api/data/redis/client.ts";
import { ENV } from "#api/env.ts";
import { app } from "#api/index.ts";
import { randomTestEmail, registerTestUser } from "#api/test/testing.ts";

const userIds = new Set<string>();
const originalKey = ENV.OPENROUTER_KEY;
const readmeUrl = "https://raw.githubusercontent.com/damianobarbati/xyz/main/README.md";
const providerUrl = "https://openrouter.ai/api/v1/chat/completions";
const readme = "# XYZ\n\n## Development\n\nStart with `bun dev`.\n";
const answer = "Run bun dev to start development.";
const input: AssistantRequest = { message: "How do I start development?" };
let provider: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
let reply: () => Response;

const providerResponse = ({ done = true }: { done?: boolean } = {}) => {
  const delta = JSON.stringify({ choices: [{ delta: { content: answer } }] });
  const response = new Response(`: keep-alive\n\ndata: ${delta}\n\n${done ? "data: [DONE]\n\n" : ""}`);
  return response;
};

beforeEach(() => {
  ENV.OPENROUTER_KEY = "test-key";
  reply = providerResponse;

  const implementation = async (url: Parameters<typeof fetch>[0]) => {
    if (url === readmeUrl) {
      const response = new Response(readme);
      return response;
    }

    assert.equal(url, providerUrl);

    const response = reply();
    return response;
  };

  provider = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(implementation, { preconnect: fetch.preconnect }),
  );
});

afterEach(async () => {
  for (const userId of userIds) await redis.del(`assistant:conversation:${userId}`);
  userIds.clear();
  provider.mockRestore();
  ENV.OPENROUTER_KEY = originalKey;
});

const account = async () => {
  const result = await registerTestUser({
    name: "Assistant User",
    email: randomTestEmail(),
    password: "test-password",
  });

  userIds.add(result.user.id);
  return result;
};

const send = async ({ cookie, body = input }: { cookie?: string; body?: unknown } = {}) => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };

  if (cookie) headers.Cookie = `session=${cookie}`;

  const response = await app.request("/assistant/chat", { method: "POST", headers, body: JSON.stringify(body) });
  return response;
};

const events = async (response: Response) => {
  assert.match(response.headers.get("content-type") ?? "", /^text\/event-stream/);

  const text = await response.text();

  const result = text
    .trim()
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => AssistantEventSchema.parse(JSON.parse(line.slice(5))));

  return result;
};

const providerMessages = () => {
  const options = provider.mock.calls.at(-1)?.[1];

  assert.ok(options);

  const { messages }: { messages: { role: string; content: string }[] } = JSON.parse(String(options.body));
  return messages;
};

describe("Assistant", () => {
  it("rejects guests and invalid input before external calls", async () => {
    const guest = await send();
    const { cookie } = await account();
    const invalid = await send({ cookie, body: { message: " " } });
    const history = await send({ cookie, body: { message: "Hello", history: [] } });

    assert.deepEqual(
      { statuses: [guest.status, invalid.status, history.status], calls: provider.mock.calls.length },
      { statuses: [401, 400, 400], calls: 0 },
    );
  });

  it("sends the full README as reference and stores history only for its owner", async () => {
    const { user, cookie } = await account();
    const response = await send({ cookie });
    const received = await events(response);

    const options = provider.mock.calls[1][1];

    assert.ok(options);

    const providerBody = JSON.parse(String(options.body));
    const reference = JSON.parse(providerBody.messages.at(-1).content);

    assert.partialDeepStrictEqual(
      {
        status: response.status,
        events: received.map((event) => event.type),
        question: reference.question,
        documentation: reference.referenceDocumentation,
        personalData: JSON.stringify(providerBody).includes(user.email),
      },
      {
        status: 200,
        events: ["text", "done"],
        question: input.message,
        documentation: readme,
        personalData: false,
      },
    );

    const other = await account();

    await events(await send({ cookie: other.cookie, body: { message: "How do I sign out?" } }));

    assert.deepEqual(
      providerMessages().map(({ role }) => role),
      ["system", "user"],
    );
  });

  it("trims complete exchanges and starts fresh after expiry", async () => {
    const { user, cookie } = await account();
    const key = `assistant:conversation:${user.id}`;

    await events(await send({ cookie, body: { message: "Question 0" } }));

    const initialTtl = await redis.ttl(key);

    assert.ok(initialTtl > 1790 && initialTtl <= 1800);
    await redis.expire(key, 10);

    for (let index = 1; index <= 4; index++) {
      await events(await send({ cookie, body: { message: `Question ${index}` } }));
    }

    assert.deepEqual(
      providerMessages()
        .slice(1, -1)
        .map(({ content }) => content),
      ["Question 1", answer, "Question 2", answer, "Question 3", answer],
    );

    const ttl = await redis.ttl(key);

    assert.ok(ttl > 1790 && ttl <= 1800);
    await redis.expire(key, 0);

    await events(await send({ cookie }));

    assert.deepEqual(
      providerMessages().map(({ role }) => role),
      ["system", "user"],
    );
  });

  it("reports an incomplete provider reply without updating the conversation or its expiry", async () => {
    const { user, cookie } = await account();
    const key = `assistant:conversation:${user.id}`;

    await events(await send({ cookie }));

    const history = await redis.lrange(key, 0, -1);
    const expiresAt = await redis.pexpiretime(key);

    reply = () => providerResponse({ done: false });

    const received = await events(await send({ cookie, body: { message: "A question with an incomplete reply" } }));

    assert.deepEqual(
      {
        events: received.map(({ type }) => type),
        history: await redis.lrange(key, 0, -1),
        expiresAt: await redis.pexpiretime(key),
      },
      { events: ["text", "error"], history, expiresAt },
    );
  });
});
