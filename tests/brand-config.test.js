import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const brand = JSON.parse(await readFile(new URL("../config/brand.json", import.meta.url), "utf8"));

test("brand JSON is the shared Papriva source of truth", async () => {
  assert.equal(brand.name, "papriva");
  assert.equal(brand.displayName, "Papriva");
  assert.equal(brand.assistantName, "Papriva Assistant");
  const browser = await readFile(new URL("../shared/brand-config.js", import.meta.url), "utf8");
  const worker = await readFile(new URL("../api/brand-config.js", import.meta.url), "utf8");
  assert.match(browser, /PAPRIVA_BRAND/);
  assert.match(browser, /"name": "papriva"/);
  assert.match(worker, /export const BRAND/);
  assert.match(worker, /"name": "papriva"/);
});

test("brand config keeps canonical GitHub Pages URL and existing Worker endpoint during migration", () => {
  assert.equal(brand.canonicalBaseUrl, "https://documentarypoint.github.io/nexora/");
  assert.equal(brand.workerBaseUrl, "https://nexora.sherebihar35.workers.dev");
  assert.ok(brand.allowedOrigins.includes("https://papriva.pages.dev"));
});
