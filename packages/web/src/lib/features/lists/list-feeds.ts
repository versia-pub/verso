/**
 * The timelines that changes to a list put out of date, which load again.
 * @module
 */
import type { List } from "../../api/mod.ts";
import type { Feed } from "../../store/feed.ts";
import { feedName, type TimelineKind } from "../timeline/sources.ts";

/** What of a list decides which posts a timeline holds. */
export type ListChange = "members" | "replies" | "exclusive";

type Feeds = {
    existingFeed(name: string): Pick<Feed, "loaded" | "loading" | "loadNewest"> | undefined;
};

/** The changes made to one list, of which only those the server takes count. */
export class ListFeedChanges {
    readonly #sent: Promise<ListChange | undefined>[] = [];

    /** Notes a change that is on its way. */
    note(change: ListChange, sent: Promise<unknown>): void {
        this.#sent.push(sent.then(() => change, () => undefined));
    }

    /**
     * Once every change is answered, loads the feeds of `feeds` that they made out of date. `list`
     * gives the list `id` as it is by then, or undefined if it is gone.
     */
    async reload(id: string, list: () => List | undefined, feeds: Feeds): Promise<void> {
        const taken = new Set(await Promise.all(this.#sent));
        const now = list();

        const again = (timeline: TimelineKind): void => {
            const feed = feeds.existingFeed(feedName(timeline));
            // One still loading may have been asked for before the change.
            if (feed?.loaded || feed?.loading) void feed.loadNewest();
        };

        if (now !== undefined && (taken.has("members") || taken.has("replies"))) {
            again({ kind: "list", id });
        }
        if (taken.has("exclusive") || (taken.has("members") && now?.exclusive)) {
            again({ kind: "home" });
        }
    }
}
