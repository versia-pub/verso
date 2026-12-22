import { version } from "$app/env";
import { launchStore } from "../lib/app/launch-store.ts";
import { type LaunchRecord, readLaunch } from "../lib/app/launch.ts";
import { currentAccount } from "../lib/session/accounts.ts";
import { browserContext } from "../lib/session/browser.ts";
import type { LayoutLoad } from "./$types";

export const ssr = false;

// Read before the first render. It must not depend on the URL, so that it runs once.
export const load = (async (): Promise<{ launch: LaunchRecord | undefined }> => ({
    launch: await readLaunch(launchStore, currentAccount(browserContext())?.id, version),
})) satisfies LayoutLoad;
