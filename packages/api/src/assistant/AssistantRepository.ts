import { type AssistantMessage, AssistantMessageSchema } from "types/Assistant.ts";
import { redis } from "#api/data/redis/client.ts";

type KeyInput = { key: string };
type AppendInput = KeyInput & { messages: AssistantMessage[]; limit: number; seconds: number };

const AssistantRepository = {
  async read({ key }: KeyInput) {
    const values = await redis.lrange(key, 0, -1);
    const result = values.map((value) => AssistantMessageSchema.parse(JSON.parse(value)));
    return result;
  },

  async append({ key, messages, limit, seconds }: AppendInput) {
    const values = messages.map((message) => JSON.stringify(message));

    const results = await redis
      .multi()
      .rpush(key, ...values)
      .ltrim(key, -limit, -1)
      .expire(key, seconds)
      .exec();

    if (!results) throw new Error("Missing conversation transaction results.");

    for (const [error] of results) {
      if (error) throw error;
    }
  },
};

export default AssistantRepository;
