import { afterAll, beforeAll, describe, it } from "bun:test";
import assert from "node:assert/strict";
import { closeTestResources, randomTestEmail, registerTestUser, removeTestUsers } from "api/test/testing.ts";
import type { Browser, Page, Route } from "playwright";
import type { AssistantEvent } from "types/Assistant.ts";
import { ENV } from "../env.ts";
import { waitFor } from "../testing.ts";
import { createBrowser } from "./browser.ts";

let browser: Browser;
const answer = "Select Logout on the dashboard to sign out.";

beforeAll(async () => {
  browser = await createBrowser();
});

afterAll(async () => {
  try {
    if (browser) await browser.close();
  } finally {
    await closeTestResources();
  }
});

const signIn = async ({ page, email }: { page: Page; email: string }) => {
  await page.goto(ENV.WEB_URL);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard");
};

const responseBody = () => {
  const events: AssistantEvent[] = [
    { type: "text", text: "Select Logout " },
    { type: "text", text: "on the dashboard to sign out." },
    { type: "done" },
  ];

  const result = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
  return result;
};

describe("XYZ assistant", () => {
  it("shows streamed replies and clears the transcript on expiry or reload", async () => {
    const email = randomTestEmail();
    const context = await browser.newContext();
    const page = await context.newPage();
    const requests: { method: string; path: string; body: unknown }[] = [];
    const firstReply = Promise.withResolvers<void>();

    try {
      await registerTestUser({ name: "Assistant User", email, password: "test-password" });

      const handleAssistantRequest = async (route: Route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const method = request.method();

        requests.push({ method, path, body: request.postDataJSON() });

        if (path !== "/assistant/chat" || method !== "POST") {
          await route.fulfill({ status: 404 });
          return;
        }

        if (requests.length === 1) await firstReply.promise;
        await route.fulfill({ contentType: "text/event-stream", body: responseBody() });
      };

      await page.route("**/assistant/**", handleAssistantRequest);
      await page.clock.install();

      await signIn({ page, email });

      const question = page.getByLabel("Question", { exact: true });
      const replies = page.getByRole("article").getByText(answer, { exact: true });

      await question.fill("How do I sign out?");
      await question.press("Enter");
      await waitFor({ check: () => assert.equal(requests.length, 1) });
      assert.equal(await page.getByRole("button", { name: "Send", exact: true }).isDisabled(), true);
      firstReply.resolve();
      await replies.waitFor();
      assert.equal(await question.inputValue(), "");
      assert.equal(await question.evaluate((element) => element === document.activeElement), true);

      await page.clock.fastForward(20 * 60 * 1000);
      await question.fill("And then?");
      await question.press("Enter");

      await waitFor({
        check: async () => {
          assert.equal(await replies.count(), 2);
        },
      });

      await page.clock.fastForward(20 * 60 * 1000);
      assert.equal(await replies.count(), 2);
      await page.clock.fastForward(10 * 60 * 1000);
      await page.getByText("Ask about the XYZ API or local setup.").waitFor();

      await question.fill("How do I find the docs?");
      await question.press("Enter");
      await replies.waitFor();
      await page.reload();
      await page.getByText("Ask about the XYZ API or local setup.").waitFor();

      assert.deepEqual(requests, [
        { method: "POST", path: "/assistant/chat", body: { message: "How do I sign out?" } },
        { method: "POST", path: "/assistant/chat", body: { message: "And then?" } },
        { method: "POST", path: "/assistant/chat", body: { message: "How do I find the docs?" } },
      ]);
    } finally {
      firstReply.resolve();
      await context.close();
      await removeTestUsers({ emails: [email] });
    }
  });
});
