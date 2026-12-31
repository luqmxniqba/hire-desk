// Starts the production build with a demonstration database that is empty every time.
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";

const port = process.argv[2] ?? "3210";
const directory = ".data/e2e";
rmSync(directory, { recursive: true, force: true });

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", port], {
  stdio: "inherit",
  env: { ...process.env, ESCARLA_MODE: "demo", ESCARLA_DATA_DIR: directory, DATABASE_URL: "", SITE_URL: `http://localhost:${port}` },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => process.exit(code ?? 0));
