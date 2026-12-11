import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import z from "zod";

const envFile = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(envFile)) loadEnvFile(envFile);

const envSchema = z.object({
  E2E_HEADED: z.enum(["0", "1"]).default("0"),
  SMTP_URI: z.url().refine((value) => ["smtp:", "smtps:"].includes(new URL(value).protocol)),
  WEB_URL: z.url().default("http://localhost:3000"),
  API_URL: z.url(),
  PROFILE_BROWSER_ENDPOINT: z.url().optional(),
});

export type Env = z.infer<typeof envSchema>;

export const ENV = envSchema.parse(process.env);
