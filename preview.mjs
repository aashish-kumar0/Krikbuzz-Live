import { chromium } from "@playwright/test";
const browser = await chromium.launch({ channel: "msedge", headless: true });
import { spawn } from "node:child_process";
import { once } from "node:events";
const server = spawn(process.execPath, ["--experimental-sqlite", "server.js"], {
  env: { ...process.env, PORT: "0", DB: ":memory:", AI_KEY: "" },
});
try {
  const port = String((await once(server.stdout, "data"))[0])
    .trim()
    .split(" ")
    .at(-1);
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log(e.message));
  page.on("console", (m) => console.log(m.text()));
  await page.goto("http://127.0.0.1:" + port);
  page.setDefaultTimeout(5000);
  await page.waitForTimeout(1400);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: "preview" + width + ".png" });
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
  console.log("Offline", await page.locator("#card").innerText());
} finally {
  server.kill();
  await browser.close();
}
