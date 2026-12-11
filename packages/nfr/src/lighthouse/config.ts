import { readFileSync } from "node:fs";
import z from "zod";

const configSchema = z.object({
  options: z.object({ port: z.number().int().min(1024).max(65535), skipAudits: z.array(z.string()) }),
  categories: z.array(z.string()).nonempty(),
  minScore: z.number().min(0).max(1),
  maxJavaScriptBytes: z.number().int().nonnegative(),
});

const readConfig = () => {
  try {
    const text = readFileSync(new URL("../../lighthouse.config.json", import.meta.url), "utf8");
    const config = JSON.parse(text);
    const validated = configSchema.parse(config);
    return validated;
  } catch (error) {
    throw new Error("Cannot load lighthouse.config.json configuration. Restore the file from Git or fix its config.", {
      cause: error,
    });
  }
};

export const lighthouseConfig = readConfig();
