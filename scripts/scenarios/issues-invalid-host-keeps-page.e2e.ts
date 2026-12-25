import { expect } from "e2e";

import { test, WEB } from "./compose.ts";

test(
  "An invalid host filter keeps the Issues page open",
  WEB,
  async ({ compose, app, browser }) => {
    await compose.project("demo");
    await compose.open("/issues?host=true");

    await app.screenshot("issues-invalid-host");
    await expect(browser.locator("h1")).toHaveText("Issues");
  },
);
