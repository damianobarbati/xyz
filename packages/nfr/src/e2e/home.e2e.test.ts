import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "bun:test";
import assert from "node:assert/strict";

import {
  checkTestDatabase,
  closeTestResources,
  enableTestTwoFactor,
  randomTestEmail,
  registerTestUser,
  removeTestUsers,
} from "api/test/testing.ts";

import type { Browser, BrowserContext, Page } from "playwright";
import { ENV } from "../env.ts";
import { createBrowser } from "./browser.ts";
import { checkLocalMail as assertLocalMail, readMailCode as receiveCode } from "./mail.ts";

let browser: Browser;
let context: BrowserContext;
let page: Page;
let email: string;
const password = "test-password";

beforeAll(async () => {
  assertLocalMail();
  await checkTestDatabase();
  browser = await createBrowser();
});

beforeEach(async () => {
  assertLocalMail();
  email = randomTestEmail();
  context = await browser.newContext();
  page = await context.newPage();
  page.setDefaultTimeout(5000);
});

afterEach(async () => {
  try {
    if (context) await context.close();
  } finally {
    await removeTestUsers({ emails: [email] });
  }
});

afterAll(async () => {
  try {
    if (browser) await browser.close();
  } finally {
    await closeTestResources();
  }
});

const fillCredentials = async () => {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
};

const seedAccount = async () => {
  await registerTestUser({ email, name: "Jane Dane", password });
};

describe("browser authentication", () => {
  it("registers with the emailed code, reloads and logs out", async () => {
    await page.goto(ENV.WEB_URL);
    await page.getByRole("button", { name: "Create an account", exact: true }).click();
    await page.getByLabel("Name", { exact: true }).fill("Jane Dane");
    await fillCredentials();
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByLabel("Email code").waitFor();
    assert.equal(await page.getByLabel("Email code").evaluate((input) => input === document.activeElement), true);

    assert.equal(
      (await context.cookies()).some((cookie) => cookie.name === "session"),
      false,
    );

    const code = await receiveCode({ email });

    const resend = page.waitForResponse("**/auth/code");

    await page.getByRole("button", { name: "Resend code" }).click();
    assert.equal((await resend).status(), 200);
    await page.getByRole("button", { name: "Create account", exact: true }).click({ trial: true });
    await page.getByLabel("Email code").fill(code);
    await page.getByLabel("Email code").press("Enter");
    await page.waitForURL("**/dashboard");
    await page.getByText(email, { exact: true }).waitFor();

    await page.reload();
    await page.getByText(email, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Logout", exact: true }).click();
    await page.waitForURL(`${ENV.WEB_URL}/`);

    assert.equal(
      (await context.cookies()).some((item) => item.name === "session"),
      false,
    );

    await page.goto(`${ENV.WEB_URL}/dashboard`);
    await page.waitForURL(`${ENV.WEB_URL}/`);
  });

  it("invalidates the pending code step when credentials change", async () => {
    await page.goto(ENV.WEB_URL);
    await page.getByRole("button", { name: "Create an account", exact: true }).click();
    await page.getByLabel("Name", { exact: true }).fill("Jane Dane");
    await fillCredentials();
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByLabel("Email code").waitFor();
    await page.getByLabel("Password", { exact: true }).fill("changed-password");
    assert.equal(await page.getByLabel("Email code").count(), 0);
  });

  it("reports an existing email without creating a session", async () => {
    await seedAccount();
    await page.goto(ENV.WEB_URL);
    await page.getByRole("button", { name: "Create an account", exact: true }).click();
    await page.getByLabel("Name", { exact: true }).fill("Jane Dane");
    await fillCredentials();
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await page.getByRole("alert").waitFor();
    assert.equal(await page.getByRole("alert").textContent(), "Email already registered. Sign in instead.");
  });

  it("signs in without asking for an email code", async () => {
    await seedAccount();
    await page.goto(ENV.WEB_URL);
    await fillCredentials();

    await page.getByLabel("Password", { exact: true }).press("Enter");
    await page.waitForURL("**/dashboard");
    await page.getByText(email, { exact: true }).waitFor();
  });

  it("does not continue login after invalid credentials", async () => {
    await seedAccount();

    let confirmations = 0;

    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/auth/login") confirmations++;
    });

    await page.goto(ENV.WEB_URL);
    await fillCredentials();
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("alert").waitFor();
    assert.equal(await page.getByRole("alert").textContent(), "Invalid email or password.");
    assert.equal(confirmations, 0);
  });

  it("requires an emailed second factor and keeps the field available for retry", async () => {
    await seedAccount();
    await enableTestTwoFactor({ email });
    await page.goto(ENV.WEB_URL);
    await fillCredentials();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Email code").waitFor();

    const code = await receiveCode({ email });
    const wrongCode = String((Number(code) + 1) % 100000).padStart(5, "0");

    await page.getByLabel("Email code").fill(wrongCode);
    await page.getByLabel("Email code").press("Enter");
    await page.getByRole("alert").waitFor();
    assert.equal(await page.getByRole("alert").textContent(), "Enter a valid code or request a new one.");
    await page.getByLabel("Email code").fill(code);
    await page.getByLabel("Email code").press("Enter");
    await page.waitForURL("**/dashboard");
    await page.getByText(email, { exact: true }).waitFor();
  });
});
