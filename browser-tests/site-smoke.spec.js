import { test, expect } from "@playwright/test";

test("Nexora homepage loads in Chromium", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/nexora/i);
  await expect(page.getByRole("heading", { name: /Free Online PDF\s*&\s*Image Tools/i })).toBeVisible();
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
