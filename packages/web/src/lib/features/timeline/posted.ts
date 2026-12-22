import type { Status } from "../../api/mod.ts";
import type { Feed } from "../../store/feed.ts";
import type { App } from "../../ui/app-context.ts";
import { feedName as profileFeedName, type ProfileTab } from "../profile/sources.ts";
import { feedName, loader, type TimelineKind } from "./sources.ts";

const home: TimelineKind = { kind: "home" };

/** The tabs of its author's profile that a new status belongs in. */
const tabsOf = (status: Status): readonly ProfileTab[] => {
    const reply = status.in_reply_to_id !== null;
    const media = status.media_attachments.length > 0 &&
        (!reply || status.account.show_media_replies);

    return ["replies", ...(reply ? [] : ["posts" as const]), ...(media ? ["media" as const] : [])];
};

const hasLoaded = (feed: Feed): boolean =>
    feed.ids.length > 0 || (feed.settled && feed.error === undefined);

/**
 * Shows the current account's new post at the top of Home and of the loaded tabs of its profile,
 * without waiting for the stream.
 */
export const showPosted = (app: Pick<App, "client" | "store">, status: Status): void => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return;

    const id = store.store.addStatus(status);
    store.feed(feedName(home), loader(home, client)).prepend(id);

    // Adding to a feed that isn't loaded would hide the rest of it.
    for (const tab of tabsOf(status)) {
        const feed = store.store.existingFeed(profileFeedName(status.account.id, tab));
        if (feed !== undefined && hasLoaded(feed)) feed.prepend(id);
    }
};
