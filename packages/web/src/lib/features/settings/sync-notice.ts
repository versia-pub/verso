import type { SyncStatus } from "../../session/preferences/sync.ts";

export const saveFailedNotice =
    "Couldn't save your settings. Your changes are kept on this device.";

/** What the settings page tells the viewer about `status`, or nothing when all is well. */
export const syncNotice = (status: SyncStatus): string | undefined => {
    if (status === "error") return saveFailedNotice;
    if (status === "offline") {
        return "You're offline. Your settings will be saved when you're back.";
    }

    return undefined;
};
