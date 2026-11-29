import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./browser-tests",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "https://documentarypoint.github.io/nexora/",
    browserName: "chromium",
    headless: true
  }
});
