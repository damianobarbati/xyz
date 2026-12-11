import { Redis } from "ioredis";
import { ENV } from "#api/env.ts";

export const redis = new Redis(ENV.REDIS_URI, { lazyConnect: true });
