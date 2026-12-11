import { type AssistantEvent, AssistantEventSchema } from "types/Assistant.ts";

async function* readAssistantLines(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      pending += decoder.decode(value, { stream: !done });

      const lines = pending.split("\n");

      pending = lines.pop() ?? "";

      for (const line of lines) {
        if (line.length > 65_536) throw new Error("Assistant event is too large");

        if (line.trim()) yield line.trimEnd();
      }

      if (pending.length > 65_536) throw new Error("Assistant event is too large");

      if (done) break;
    }

    if (pending.trim()) yield pending.trimEnd();
  } finally {
    try {
      await reader.cancel();
    } finally {
      reader.releaseLock();
    }
  }
}

export async function* readAssistantEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AssistantEvent> {
  for await (const line of readAssistantLines(body)) {
    if (!line.startsWith("data:")) continue;

    const event = AssistantEventSchema.parse(JSON.parse(line.slice(5).trimStart()));

    yield event;
  }
}
