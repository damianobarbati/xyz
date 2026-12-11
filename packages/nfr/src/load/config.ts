import { readFileSync } from "node:fs";
import z from "zod";

const loadBudgetSchema = z.object({
  endpoint: z.string().startsWith("/"),
  minRequestsPerSecond: z.number().positive(),
  maxP99Ms: z.number().nonnegative(),
});

const configSchema = z.object({ register: loadBudgetSchema });

const readConfig = () => {
  try {
    const text = readFileSync(new URL("../../load-test.config.json", import.meta.url), "utf8");
    const config = JSON.parse(text);
    const validated = configSchema.parse(config);
    return validated;
  } catch (error) {
    throw new Error("Cannot load load-test.config.json configuration. Restore the file from Git or fix its config.", {
      cause: error,
    });
  }
};

export const loadTestConfig = readConfig();
