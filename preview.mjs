import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : undefined,
  headless: true,
});
const isolatedEnv = { ...process.env };
for (const k of [
  "DATABASE_URL",
  "REDIS_URL",
  "VERCEL",
  "MATCH_IDS",
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
])
  delete isolatedEnv[k];
import { spawn } from "node:child_process";
import { once } from "node:events";
const server = spawn(process.execPath, ["server.js"], {
  env: {
    ...isolatedEnv,
    NODE_ENV: "test",
    ROLE: "all",
    PORT: "0",
    DB: ":memory:",
    AI_KEY: "",
    AUTO_MIGRATE: "true",
  },
});
try {
  const port = String(
    (
      await Promise.race([
        once(server.stdout, "data"),
        once(server, "exit").then(() => {
          throw Error("Preview failed to start");
        }),
      ])
    )[0],
  )
    .trim()
    .split(" ")
    .at(-1);
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => console.log(m.text()));
  await page.goto("http://127.0.0.1:" + port);
  page.setDefaultTimeout(5000);
  await page.waitForTimeout(1400);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: "preview" + width + ".png" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.click("#browse");
    await page.selectOption("#format", "Test");
    if (await page.locator("[data-star]").count()) {
      await page.locator("[data-star]").first().click();
      await page.click("#saved");
      assert.equal(await page.locator(".fixture-item").count(), 1);
      await page.click("[data-star]");
    }
    await page.click("#dismiss");
    await page.click("[data-view=charts]");
    await page.waitForSelector("#charts .bar-row svg");
    await page.click("[data-view=feed]");
    await page.waitForSelector("#deliveries .entry");
    assert.ok((await page.locator("#deliveries .entry").count()) <= 12);
    const feed = page.locator("#deliveries");
    const height = (await feed.boundingBox()).height;
    assert.ok(height <= 510);
    await page.selectOption("#period", { index: 1 });
    await page.selectOption("#events", "W");
    for (const outcome of await feed.locator(".ball").allTextContents())
      assert.equal(outcome, "W");
    assert.equal((await feed.boundingBox()).height, height);
    await page.click("#latest");
    assert.equal(await page.inputValue("#period"), "");
    assert.equal(await page.inputValue("#events"), "");
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.click("#account");
  await page.click("#switch");
  await page.fill("[name=name]", "Test Fan");
  await page.fill("[name=email]", "test" + Date.now() + "@example.com");
  await page.fill("[name=password]", "samplepass");
  await page.click("#login button");
  await page.click('[data-pick="6-10"]');
  await page.waitForSelector(".chosen");
  await page.click("#mobileRanks");
  await page.waitForSelector("#body table");
  await page.click("#close");
  await page.click("[data-view=chat]");
  await page.fill("#send input", "What a match!");
  await page.click("#send button");
  await page.waitForSelector("#messages b");
  await page.click(".chips button:first-child");
  await page.waitForFunction(() =>
    document.querySelector("#answer").innerText.includes("off"),
  );
  await page.click("[data-view=card]");
  await page.context().setOffline(true);
  await page.reload();
  await page.click("[data-view=card]", { timeout: 4000 });
  await page.waitForSelector("#card table");
  assert.match(await page.locator("#card").innerText(), /Bowling/);
  await page.context().setOffline(false);
  await page.waitForFunction(
    () => document.querySelector("#live").textContent === "Live",
  );
  assert.deepEqual(errors, []);
  console.log("Browser flow including offline reload and reconnect passed.");
} finally {
  server.kill();
  await browser.close();
}
