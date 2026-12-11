import { it } from "bun:test";
import assert from "node:assert/strict";
import type { AssistantEvent } from "types/Assistant.ts";
import { readAssistantEvents } from "#web/components/assistantStream.ts";

it("reads SSE JSON events across byte boundaries and preserves newlines in text", async () => {
  const expected = [{ type: "text", text: "caffè\nsecond line" }, { type: "done" }];

  const bytes = new TextEncoder().encode(
    `: heartbeat\r\n\r\n${expected.map((event) => `data: ${JSON.stringify(event)}\r\n\r\n`).join("")}`,
  );

  let position = 0;

  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (position === bytes.length) controller.close();
      else controller.enqueue(bytes.slice(position, ++position));
    },
  });

  const received: AssistantEvent[] = [];

  for await (const event of readAssistantEvents(body)) received.push(event);
  assert.deepEqual(received, expected);
});
