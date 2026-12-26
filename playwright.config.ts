import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  respectGitIgnore: false,
  testMatch: "**/browser.spec.ts",
  use: { channel: "chrome", deviceScaleFactor: 0.75 },
  workers: 1,
});
