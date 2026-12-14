import { test, expect } from "@playwright/test";

test("Papriva homepage loads in Chromium", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/papriva/i);
  await expect(page.locator(".hero h1")).toBeVisible();
  await expect(page.locator("#sidebar .logo")).toContainText("papriva");
  expect(await page.evaluate(() => window.PAPRIVA_BRAND?.name)).toBe("papriva");
});

test("tool search filters the tools list", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "Search PDF and image tools" });
  await search.fill("Merge PDF");
  const mergeCard = page.locator(".tool-card").filter({ hasText: "Merge PDF" }).first();
  await expect(mergeCard).toBeVisible();
  await search.fill("this-tool-does-not-exist");
  await expect(mergeCard).toBeHidden();
});
