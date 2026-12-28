import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { unzipSync, strFromU8 } from "fflate";
import { launch } from "./harness.ts";

test("Codex endpoints are fixed, local login is opt-in, credentials stay outside the database", async (t) => {
  const model = "gpt-6.3-astra";
  const app = await launch({
    PI_CODEX_MODEL: model,
    CODEX_HOME: join(tmpdir(), "pi-no-login-" + randomUUID()),
  });
  t.after(app.close);
  const state = await app.api("state");
  assert.equal(state.models[0].id, model);
  assert.equal(state.models[0].source, "codex");
  assert.equal(state.models[0].endpoint, "https://chatgpt.com/backend-api");
  assert.ok(!("key" in state.models[0]));
  assert.equal((await app.api("new", { space: "default" })).model, model);
  await assert.rejects(
    app.api("model", { id: model, endpoint: "https://example.org" }),
    /Codex/,
  );
  await assert.rejects(app.api("unmodel", { id: model }), /Codex/);
  await assert.rejects(app.api("probe", { id: model }), /Codex/);
  const other = await launch();
  t.after(other.close);
  assert.equal(
    (await other.api("state")).models.some(
      (m: { source: string }) => m.source === "codex",
    ),
    false,
  );
});

test("docs require login, preserve article content and have a plain text fallback", async (t) => {
  const app = await launch();
  t.after(app.close);
  const headers = { authorization: "Bearer " + app.token };
  assert.equal((await fetch(app.url + "/docs")).status, 401);
  for (const path of [
    "/docs/download.html",
    "/docs/guide.zip",
    "/docs/architecture.pdf",
  ]) {
    const loggedOut = await fetch(app.url + path);
    assert.equal(loggedOut.status, 401);
    assert.equal(loggedOut.headers.get("content-disposition"), null);
  }
  const response = await fetch(app.url + "/docs/", { headers });
  assert.equal(response.status, 200);
  const page = await response.text();
  const nonce = page.match(/<script nonce="([^"]+)">/)?.[1];
  assert.ok(
    nonce &&
      response.headers
        .get("content-security-policy")
        .includes("'nonce-" + nonce + "'"),
  );
  assert.ok(page.includes("<noscript>"));
  assert.equal(
    (await fetch(app.url + "/docs/missing.html", { headers })).status,
    404,
  );
  const md = await (
    await fetch(app.url + "/docs/README.md", { headers })
  ).text();
  const pdf = await fetch(app.url + "/docs/architecture.pdf", { headers });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  assert.equal(
    pdf.headers.get("content-disposition"),
    'attachment; filename="architecture.pdf"',
  );
  const pdfBytes = Buffer.from(await pdf.arrayBuffer());
  assert.equal(pdfBytes.toString("ascii", 0, 5), "%PDF-");
  assert.ok(pdfBytes.equals(readFileSync("docs/architecture.pdf")));
  const zip = await fetch(app.url + "/docs/guide.zip", { headers });
  assert.equal(zip.status, 200);
  assert.equal(
    zip.headers.get("content-disposition"),
    'attachment; filename="guide.zip"',
  );
  assert.equal(zip.headers.get("content-type"), "application/zip");
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const html = readFileSync("docs/index.html", "utf8").replaceAll("\r\n", "\n");
  const single = await fetch(app.url + "/docs/download.html", { headers });
  assert.equal(
    single.headers.get("content-disposition"),
    'attachment; filename="pi-dsh-guide.html"',
  );
  assert.equal(single.headers.get("content-type"), "text/html; charset=utf-8");
  assert.ok((await single.text()).replaceAll("\r\n", "\n") === html);
  assert.equal(strFromU8(files["index.html"]).replaceAll("\r\n", "\n"), html);
  const guide = JSON.parse(readFileSync("guide.json", "utf8"));
  assert.ok(guide.chapters.length >= 15);
  for (const { title, id } of guide.chapters) {
    assert.ok(md.includes(title) && md.includes('id="' + id + '"'), id);
    assert.ok(page.includes(title) && page.includes("#c-" + id), id);
  }
});
