import { fileURLToPath } from "node:url";
import { serve } from "bun";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { prettyJSON } from "hono/pretty-json";
import { trimTrailingSlash } from "hono/trailing-slash";
import { errorHandler, routeDocs } from "nano-fw";
import { runMigrations } from "nano-fw/data";
import { database } from "#api/data/pg/client.ts";
import { redis } from "#api/data/redis/client.ts";
import { ERRORS } from "#api/errors.ts";
import { log, writeLog } from "#api/middleware/log.ts";
import { router } from "#api/router.ts";
import packageMetadata from "../package.json" with { type: "json" };

export const app = new Hono();

app.use(log);
app.use(cors({ origin: (origin) => origin, credentials: true }));
app.use(prettyJSON({ space: 2 }));
app.use(trimTrailingSlash());

app.onError(errorHandler);

const docsAssets = fileURLToPath(new URL("./docs", import.meta.url));

app.route("/", router);

routeDocs(app, "/", {
  docsAssets,
  packageMetadata,
  errors: ERRORS,
  tagOrder: ["Auth", "AI Assistant", "Health"],
  faviconUrl: "/favicon.svg",
  logoUrl: "/mark.svg",
});

type StartServerInput = { port?: number };

export const startServer = ({ port = 8080 }: StartServerInput = {}) => {
  const server = serve({ fetch: app.fetch, hostname: "0.0.0.0", port, idleTimeout: 0 });

  writeLog({ msg: `API serving at http://127.0.0.1:${server.port}` });
  return server;
};

if (import.meta.main) {
  const { up } = await import("#api/data/pg/migrations/20260101000000_schema.ts");

  await runMigrations({ database, migrations: { "20260101000000_schema.ts": up } });

  const server = startServer();
  let stopping = false;

  const stop = async () => {
    if (stopping) return;

    stopping = true;
    await server.stop(true);

    try {
      await database.destroy();
    } finally {
      redis.disconnect();
    }
  };

  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
