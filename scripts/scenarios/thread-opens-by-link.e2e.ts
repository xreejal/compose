import { expect } from "e2e";

import { test, WEB } from "./compose.ts";

test(
  "A seeded thread opens by its link and shows its history",
  WEB,
  async ({ compose, app, screen }) => {
    const project = await compose.project("demo");
    const thread = await compose.thread({
      project,
      title: "Earlier work",
      messages: ["first", "second"],
    });
    await compose.open(thread);

    await expect(screen.getByText("second fixture turn complete", { exact: false })).toBeVisible();
    await app.screenshot("thread");
  },
);
