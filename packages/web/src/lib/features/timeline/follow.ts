/**
 * Keeps a timeline's feed up to date while its page is open.
 * @module
 */
import type { Live } from "../../live/live.ts";
import type { Store } from "../../store/store.ts";
import type { Client } from "../../api/mod.ts";
import { feedName, loader, subscription, type TimelineKind } from "./sources.ts";

/**
 * Streams the timeline's new statuses into its feed. Returns the function that stops it, or
 * nothing when the account's `user` stream feeds the timeline.
 */
export const follow = (
    timeline: TimelineKind,
    live: Live,
    store: Store,
    client: Client,
): (() => void) | undefined => {
    const stream = subscription(timeline);
    if (stream === undefined) return undefined;

    return live.subscribe(stream, {
        statuses: store.feed(feedName(timeline), loader(timeline, client)),
    });
};

/** Catches up a feed that has statuses, if its timeline's own stream didn't feed it while away. */
export const catchUpOnReturn = (
    timeline: TimelineKind,
    feed: { readonly ids: readonly string[]; catchUp(): Promise<unknown> },
): void => {
    if (subscription(timeline) === undefined || feed.ids.length === 0) return;

    void feed.catchUp();
};
