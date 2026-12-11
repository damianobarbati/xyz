import { redis } from "#api/data/redis/client.ts";

type IncrementInput = { key: string; seconds: number };

const AuthRepository = {
  async increment({ key, seconds }: IncrementInput) {
    const results = await redis.multi().incr(key).expire(key, seconds, "NX").exec();

    if (results === null || results.length !== 2)
      throw new Error("Missing authentication counter transaction results.");

    for (const [error] of results) {
      if (error) throw error;
    }

    const result = Number(results[0][1]);
    return result;
  },
};

export default AuthRepository;
