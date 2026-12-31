import { defineConfig } from "@playwright/test";

/**
 * Browser tests. They run against a production build with an empty demonstration database of its
 * own (.data/e2e), so nothing you have open is touched.
 *
 * CHROMIUM_PATH points at a browser that is already installed, instead of the one Playwright downloads.
 */
const port = 3210;

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".data/e2e-results",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: `http://localhost:${port}`,
    browserName: "chromium",
    locale: "en-GB",
    timezoneId: "Europe/London",
    // Every movement also has a still version, which is the one worth waiting for in a test.
    contextOptions: { reducedMotion: "reduce" },
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
    screenshot: "only-on-failure",
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npm run build && node tests/e2e/serve.mjs ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
