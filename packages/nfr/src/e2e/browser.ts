import { chromium, type LaunchOptions } from "playwright";
import { ENV } from "../env.ts";
import { browserProfileDirectory } from "../profile/report.ts";

const headed = ENV.E2E_HEADED === "1";

export const browserOptions: LaunchOptions = { headless: !headed };

export const typingOptions = { delay: headed ? 20 : 0 };

export const clickOptions = { delay: headed ? 500 : 0 };

export const createBrowser = async () => {
  const endpoint = ENV.PROFILE_BROWSER_ENDPOINT;

  if (!endpoint) {
    const browser = await chromium.launch(browserOptions);
    return browser;
  }

  const browser = await chromium.connect(endpoint);
  const { monitorBrowser } = await import("../profile/browser.ts");

  monitorBrowser({ browser, directory: browserProfileDirectory, label: () => "e2e" });
  return browser;
};
