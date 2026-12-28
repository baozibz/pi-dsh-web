import { chromium } from "playwright-core";
import { launch } from "./harness.ts";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { unzipSync } from "fflate";
const backend = await launch({ PI_CODEX_MODEL: "gpt-6.3-astra" });
let browser: import("playwright-core").Browser;
try {
  const chapters: {
    id: string;
    title: string;
    figures?: { alt: string; diagram?: boolean }[];
  }[] = JSON.parse(readFileSync("guide.json", "utf8")).chapters;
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
  const folder = mkdtempSync(resolve(tmpdir(), "pi-docs-"));
  const save = async (label: string, name: string) => {
    const downloaded = online.waitForEvent("download");
    await online.getByRole("link", { name: label, exact: true }).click();
    const file = await downloaded;
    assert.equal(file.suggestedFilename(), name);
    const path = resolve(folder, name);
    await file.saveAs(path);
    return readFileSync(path);
  };
  const single = await save("保存单页", "pi-dsh-guide.html");
  assert.ok(single.equals(readFileSync("docs/index.html")));
  const pdf = await save("架构图册 PDF", "architecture.pdf");
  assert.ok(pdf.equals(readFileSync("docs/architecture.pdf")));
  const archive = await save("下载 ZIP", "guide.zip");
  assert.ok(archive.equals(readFileSync("docs/guide.zip")));
  const extracted = unzipSync(archive);
  assert.ok(single.equals(extracted["index.html"]));
  const offlinePath = resolve(folder, "index.html");
  writeFileSync(offlinePath, extracted["index.html"]);
  const plain = await browser.newPage({
    javaScriptEnabled: false,
    offline: true,
    viewport: { width: 390, height: 844 },
  });
  await plain.goto(pathToFileURL(resolve(folder, "pi-dsh-guide.html")).href);
  for (const { id } of chapters)
    assert.ok(await plain.locator("#c-" + id + " article").isVisible(), id);
  await plain.close();
  console.log(
    "HTML, PDF and ZIP downloads, archive contents and offline reading without JavaScript OK",
  );
  const offline = await context.newPage();
  await offline.route(/^https?:/, (route) => route.abort());
  await offline.goto(pathToFileURL(offlinePath).href);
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
      const images = doc.locator("#c-" + chapter.id + " .guide-shot img");
      assert.equal(
        await images.count(),
        chapter.figures?.length ?? 0,
        chapter.id,
      );
      for (const [i, img] of (await images.all()).entries()) {
        await img.evaluate((el: HTMLImageElement) => el.decode());
        assert.ok(
          await img.evaluate(
            (el: HTMLImageElement) =>
              el.naturalWidth > 0 &&
              el.alt.length > 0 &&
              el.src.startsWith("data:image/"),
          ),
        );
        const expected = chapter.figures[i];
        assert.equal(await img.getAttribute("alt"), expected.alt);
        assert.ok(
          (await img.getAttribute("src")).startsWith(
            expected.diagram
              ? "data:image/svg+xml;base64,"
              : "data:image/png;base64,",
          ),
        );
      }
      const panels = doc.locator("#c-" + chapter.id + " .panel");
      for (const panel of await panels.all()) {
        const answers = panel.locator(".answers:visible");
        const first = await answers.innerText();
        for (const select of await panel.locator("select").all())
          await select.selectOption({
            index: (await select.locator("option").count()) - 1,
          });
        assert.notEqual(await answers.innerText(), first);
      }
    }
    await doc.evaluate(() => {
      location.hash = "c-map";
    });
    const link = doc.locator("#c-map .diagram svg a").first();
    const target = await link.getAttribute("href");
    await link.click();
    await doc.waitForFunction((hash) => location.hash === hash, target);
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
    for (const chapter of chapters) {
      await doc.evaluate((id) => {
        location.hash = "c-" + id;
      }, chapter.id);
      await doc.locator("#c-" + chapter.id).waitFor();
      assert.equal(
        await doc.evaluate(() => document.documentElement.scrollWidth),
        390,
        chapter.id,
      );
      for (const [index, fig] of (chapter.figures ?? []).entries()) {
        await doc
          .locator("#c-" + chapter.id + " .guide-shot button")
          .nth(index)
          .click();
        const large = doc.locator("#zoom img");
        await large.waitFor();
        assert.equal(await large.getAttribute("alt"), fig.alt);
        await large.click();
        assert.ok(await large.evaluate((el) => el.classList.contains("full")));
        await doc.keyboard.press("Escape");
        await doc.locator("#zoom").waitFor({ state: "hidden" });
      }
    }
    console.log(
      doc.url().split(":")[0],
      chapters.length,
      "chapters, images, zoom, navigation, controls, search and narrow layout OK",
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await backend.close();
}
