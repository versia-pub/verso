import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import { controlPort, port, remotePort } from "./ports.ts";

export default defineConfig({
    testDir: ".",
    testMatch: "*.e2e.ts",
    forbidOnly: true,
    outputDir: join(tmpdir(), "verso-e2e-results"),
    // A busy machine can take over 5 s to load the app, and a test often loads it several times.
    timeout: 90_000,
    expect: { timeout: 15_000 },
    // Requests a service worker answers skip `page.route`, so only `offline.e2e.ts` lets it in.
    use: { baseURL: `http://localhost:${port}`, serviceWorkers: "block" },
    projects: [{ name: "chromium", use: { browserName: "chromium" } }],
    webServer: {
        command:
            "deno run --allow-read --allow-write --allow-env --allow-net --allow-run --unstable-no-legacy-abort ../../../scripts/dev_server.ts",
        url: `http://localhost:${port}/health`,
        reuseExistingServer: false,
        timeout: 120_000,
        // The default is SIGKILL, which would leave the server's temp dir behind.
        gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
        env: {
            VERSO_DEV_PORT: String(port),
            VERSO_DEV_REMOTE_PORT: String(remotePort),
            VERSO_DEV_CONTROL_PORT: String(controlPort),
        },
    },
});
