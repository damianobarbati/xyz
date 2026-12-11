import { afterAll, beforeAll, it } from "bun:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { closeTestResources, randomTestEmail, registerTestUser, removeTestUsers } from "api/test/testing.ts";
import lighthouse, { type Flags } from "lighthouse";
import { chromium } from "playwright";
import { ENV } from "../env.ts";
import { lighthouseConfig } from "./config.ts";

const availablePort = async () => {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();

  assert.ok(address && typeof address !== "string");

  const port = address.port;
  const closed = once(server, "close");

  server.close();
  await closed;
  return port;
};

beforeAll(async () => {
  await rm(new URL("../../../../.report/lighthouse/", import.meta.url), { recursive: true, force: true });
});

afterAll(closeTestResources);

for (const route of ["home", "dashboard"]) {
  const categories =
    route === "dashboard"
      ? lighthouseConfig.categories.filter((category) => category !== "seo")
      : lighthouseConfig.categories;

  it(`${route} meets Lighthouse budgets`, async () => {
    const failures: string[] = [];
    const emails = new Set<string>();
    const port = await availablePort();
    const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });

    try {
      const connectionBrowser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      const page = await connectionBrowser.contexts()[0].newPage();
      await page.goto(ENV.WEB_URL);

      if (route === "dashboard") {
        const email = randomTestEmail();
        const password = "test-password";

        emails.add(email);
        await registerTestUser({ email, password, name: "Lighthouse User" });

        const response = await page.request.post(`${ENV.API_URL}/auth/login`, {
          data: { email, password, code: null },
        });

        assert.equal(response.status(), 200);
      }

      const connection = await page.context().newCDPSession(page);

      const url = route === "home" ? ENV.WEB_URL : `${ENV.WEB_URL}/dashboard`;

      await connection.send("Network.clearBrowserCache");

      const options: Flags = {
        ...lighthouseConfig.options,
        port,
        output: ["html", "json"],
        disableStorageReset: route === "dashboard",
      };

      const result = await lighthouse(url, options);
      if (!result) throw new Error(`Lighthouse ${route} returned no result.`);

      const directory = new URL(`../../../../.report/lighthouse/${route}/`, import.meta.url);

      await mkdir(directory, { recursive: true });
      await writeFile(new URL("report.html", directory), result.report[0]);
      await writeFile(new URL("report.json", directory), result.report[1]);

      const { lhr } = result;
      if (lhr.runtimeError) failures.push(`${route}: ${lhr.runtimeError.message}`);

      if (new URL(lhr.finalDisplayedUrl).pathname !== new URL(url).pathname) {
        failures.push(`${route}: unexpected redirect.`);
      }

      for (const category of categories) {
        const categoryResult = lhr.categories[category];
        const score = categoryResult ? categoryResult.score : undefined;

        if (typeof score !== "number" || score < lighthouseConfig.minScore) {
          failures.push(`${route}: ${category} score ${score}, minimum ${lighthouseConfig.minScore}.`);
        }
      }

      const summary = lhr.audits["resource-summary"].details;

      const script =
        summary && "items" in summary ? summary.items.find((item) => item.resourceType === "script") : undefined;

      const bytes = script ? script.transferSize : undefined;

      if (typeof bytes !== "number" || bytes > lighthouseConfig.maxJavaScriptBytes) {
        failures.push(`${route}: JavaScript ${bytes} bytes, maximum ${lighthouseConfig.maxJavaScriptBytes}.`);
      }

      const status = lhr.audits["http-status-code"].score;
      if (status !== 1) failures.push(`${route}: HTTP status audit failed.`);
      console.log(`Lighthouse ${route}: reports saved to ${directory.pathname}`);
    } finally {
      try {
        await browser.close();
      } finally {
        await removeTestUsers({ emails });
      }
    }

    assert.deepEqual(failures, []);
  }, 120_000);
}
