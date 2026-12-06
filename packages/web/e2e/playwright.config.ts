import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const port = Number(Deno.env.get("VERSO_E2E_PORT") ?? 8137);

export default defineConfig({
    testDir: ".",
    testMatch: "*.e2e.ts",
    forbidOnly: true,
    outputDir: join(tmpdir(), "verso-e2e-results"),
    use: { baseURL: `http://localhost:${port}` },
    projects: [{ name: "chromium", use: { browserName: "chromium" } }],
    webServer: {
        command: "deno run --allow-read --allow-write --allow-env --allow-run ../dev/server.ts",
        url: `http://localhost:${port}/health`,
        reuseExistingServer: false,
        timeout: 120_000,
        // The default is SIGKILL, which would leave the server's temp dir behind.
        gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
        env: { VERSO_DEV_PORT: String(port) },
    },
});
