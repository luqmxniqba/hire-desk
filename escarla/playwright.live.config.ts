import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * Browser tests of live mode: the production build with a real Supabase on this machine and a
 * stand-in for the email service. See docs/DEPLOYMENT.md, "Trying live mode on your own machine".
 */
const port = 3220;

export default defineConfig({
  ...base,
  testDir: "tests/live",
  outputDir: ".data/live-results",
  timeout: 120_000,
  use: { ...base.use, baseURL: `http://localhost:${port}` },
  projects: [{ name: "live", use: { viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npm run build && npx tsx tests/live/serve.ts ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
