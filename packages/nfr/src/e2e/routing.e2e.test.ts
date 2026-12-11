import { test } from "bun:test";
import assert from "node:assert/strict";
import { ENV } from "../env.ts";
import { createBrowser } from "./browser.ts";

test("keeps unknown routes through reload and browser history", async () => {
  const browser = await createBrowser();
  const missingUrl = new URL("/missing-route", ENV.WEB_URL).href;

  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(ENV.WEB_URL);
    await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();

    const response = await page.goto(missingUrl);

    assert.ok(response);
    assert.equal(response.status(), 404);
    await page.getByRole("heading", { name: "Not found", exact: true }).waitFor();
    assert.equal(page.url(), missingUrl);
    await page.reload();
    await page.getByRole("heading", { name: "Not found", exact: true }).waitFor();
    await page.goBack();
    await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    await page.goForward();
    await page.getByRole("heading", { name: "Not found", exact: true }).waitFor();
    assert.equal(page.url(), missingUrl);
  } finally {
    await browser.close();
  }
});
