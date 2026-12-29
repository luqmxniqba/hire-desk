import path from "node:path";
import { defineConfig } from "vitest/config";

const root = import.meta.dirname;

export default defineConfig({
  resolve: {
    alias: {
      "@": path.join(root, "src"),
      "@messages": path.join(root, "messages"),
      // The real package throws outside a server bundle, which is its job.
      "server-only": path.join(root, "tests/support/empty.ts"),
    },
  },
  test: {
    environment: "node",
    pool: "forks",
    maxWorkers: 3,
    testTimeout: 30_000,
    hookTimeout: 90_000,
    // It imports parts of Next.js by names that only a bundler, or Vite, can follow.
    server: { deps: { inline: ["next-intl"] } },
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        extends: true,
        test: {
          name: "db",
          include: ["tests/db/**/*.test.ts"],
          globalSetup: ["tests/support/prepare.ts"],
          setupFiles: ["tests/support/own-database.ts"],
          // Against a real server every file starts the one database again, so they take turns.
          fileParallelism: !process.env.TEST_DATABASE_URL,
        },
      },
    ],
  },
});
