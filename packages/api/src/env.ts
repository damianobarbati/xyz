import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import z from "zod";

const envFile = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(envFile)) loadEnvFile(envFile);

const envSchema = z.object({
  APP_ENV: z.enum(["local", "development", "staging", "production"]),
  TZ: z.string().min(1),
  DEBUG: z.string().default(""),
  LOG_FORMAT: z.enum(["text", "json"]).default("text"),
  PG_URI: z.string().min(1),
  REDIS_URI: z.string().min(1),
  AUTH_SECRET: z.string().min(1),
  OPENROUTER_KEY: z.string().trim().default(""),
  SMTP_URI: z.url().refine((value) => ["smtp:", "smtps:"].includes(new URL(value).protocol)),
  SMTP_FROM: z.email().optional(),
  WEB_URL: z.url(),
});

export type Env = z.infer<typeof envSchema>;

export const ENV = envSchema.parse(process.env);
