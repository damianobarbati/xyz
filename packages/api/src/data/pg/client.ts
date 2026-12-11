import { createDatabase } from "nano-fw/data";
import { ENV } from "#api/env.ts";

export const database = createDatabase({ connectionString: ENV.PG_URI, packageName: "xyz" });
