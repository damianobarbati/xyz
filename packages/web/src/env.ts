import z from "zod";

const envSchema = z.object({ API_URL: z.url() });

export type Env = z.infer<typeof envSchema>;

const loadEnvironment = async (): Promise<Env> => {
  const response = await fetch("/env", { cache: "no-store" });
  if (!response.ok) throw new Error("Cannot load application configuration");

  const configuration = await response.json();
  const result = envSchema.parse(configuration);
  return result;
};

export const ENV = import.meta.env.SSR ? null : await loadEnvironment();
