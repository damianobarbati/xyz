import { test } from "bun:test";
import assert from "node:assert/strict";
import "../env.ts";
import { createReport } from "./report.ts";
import { runTests } from "./tests.ts";

test("reports failures from a real workload", async () => {
  const report = createReport({ target: "api", scope: "failed load suite" });

  await runTests({
    project: "load",
    report,
    signal: new AbortController().signal,
    env: { API_URL: "http://127.0.0.1:1" },
  });

  assert.ok(report.errors.includes("load tests failed."));

  assert.ok(
    report.tests.some(
      (result) =>
        result.state === "failed" &&
        result.errors.some((error) => /fetch failed|Unable to connect|Connection refused/.test(error)),
    ),
  );
});
