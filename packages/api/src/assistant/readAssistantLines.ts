export async function* readAssistantLines(body: ReadableStream<Uint8Array>) {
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
