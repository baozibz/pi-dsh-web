import { chromium } from "playwright-core";
import { launch } from "./harness.ts";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const backend = await launch({ PI_CODEX_MODEL: "gpt-6.3-astra" });
let browser: import("playwright-core").Browser;
try {
  const chapters = JSON.parse(readFileSync("guide.json", "utf8")).chapters;
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  const context = await browser.newContext({ colorScheme: "light" });
  context.setDefaultTimeout(6500);
  const page = await context.newPage();
  const errors: string[] = [];
  const watch = (page: import("playwright-core").Page) => {
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 120));
    });
  };
  assert.equal(
    (await context.request.get(backend.url + "/docs/")).status(),
    401,
  );
  await page.goto(
    backend.url + "/#token=" + backend.token + "&model=gpt-6.3-astra",
  );
  await page.waitForSelector("#model span");
  assert.equal(await page.locator("#model span").innerText(), "gpt-6.3-astra");
  await page.click('#side [data-act="more"]');
  const opened = context.waitForEvent("page");
  await page.click('#pop [data-act="docs"]');
  const online = await opened;
  const offline = await context.newPage();
  await offline.goto(pathToFileURL(resolve("docs/index.html")).href);
  for (const doc of [online, offline]) {
    watch(doc);
    await doc.locator('a[href="#preface"]:visible').first().click();
    await doc.waitForTimeout(150);
    for (const chapter of chapters) {
      await doc.evaluate((id) => {
        location.hash = "c-" + id;
      }, chapter.id as string);
      await doc.waitForFunction(
        (title) =>
          document.querySelector("article:not([hidden])")?.parentElement &&
          Array.from(document.querySelectorAll("article")).some(
            (a) =>
              a.offsetHeight > 0 &&
              a.innerText.includes(title) &&
              a.innerText.length > 150,
          ),
        chapter.title,
      );
    }
    await doc.locator("#find").click();
    await doc.locator("input:visible").first().fill("createAgent");
    await doc.waitForFunction(() =>
      document
        .querySelector<HTMLElement>("#search")
        ?.innerText.includes("createAgent"),
    );
    await doc.locator("#search").evaluate((d: HTMLDialogElement) => d.close());
    await doc.locator("#mode").click();
    await doc.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await doc.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    console.log(
      doc.url().split(":")[0],
      chapters.length,
      "chapters with visible text, search and narrow layout OK",
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await backend.close();
}
