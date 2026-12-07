import type { Status } from "../../api/mod.ts";
import type { App } from "../../ui/app-context.ts";
import { feedName, loader, type TimelineKind } from "./sources.ts";

const home: TimelineKind = { kind: "home" };

/** Shows the current account's new post at the top of Home, without waiting for the stream. */
export const showPostedOnHome = (app: Pick<App, "client" | "store">, status: Status): void => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return;

    const id = store.store.addStatus(status);
    store.feed(feedName(home), loader(home, client)).prepend(id);
};
