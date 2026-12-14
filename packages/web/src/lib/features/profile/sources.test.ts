import { assertEquals } from "@std/assert";
import type { Client, PageQuery } from "../../api/mod.ts";
import { status } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import {
    feedName,
    loader,
    openFeed,
    pinnedFeedName,
    pinnedLoader,
    profileTabs,
} from "./sources.ts";

/** A client that records the statuses requests and answers with one status. */
const recording = () => {
    const calls: unknown[][] = [];
    const client = {
        accounts: {
            statuses: (id: string, query: PageQuery) => {
                calls.push([id, query]);

                return Promise.resolve({ items: [status({ id: "7" })] });
            },
        },
    } as unknown as Pick<Client, "accounts">;

    return { client, calls };
};

Deno.test("the media tab is there only when the account shows its media", () => {
    assertEquals(profileTabs({ show_media: true }), ["posts", "replies", "media"]);
    assertEquals(profileTabs({ show_media: false }), ["posts", "replies"]);
});

Deno.test("each tab and the pinned posts have a feed name per account", () => {
    assertEquals(feedName("5", "posts"), "account:5:posts");
    assertEquals(feedName("5", "replies"), "account:5:replies");
    assertEquals(feedName("5", "media"), "account:5:media");
    assertEquals(pinnedFeedName("5"), "account:5:pinned");
});

Deno.test("each tab asks for its own statuses and gives them", async () => {
    const { client, calls } = recording();
    const shown = { id: "5", show_media_replies: false };
    const withReplies = { id: "5", show_media_replies: true };

    const loaded = await loader(client, shown, "posts")({ max_id: "9" });
    await loader(client, shown, "replies")({});
    await loader(client, shown, "media")({ min_id: "3" });
    await loader(client, withReplies, "media")({});

    assertEquals(loaded.map(({ id }) => id), ["7"]);
    assertEquals(calls, [
        ["5", { max_id: "9", exclude_replies: true }],
        ["5", {}],
        ["5", { min_id: "3", only_media: true, exclude_replies: true }],
        ["5", { only_media: true }],
    ]);
});

Deno.test("the posts tab keeps its own exclude_replies over the query's", async () => {
    const { client, calls } = recording();
    const shown = { id: "5", show_media_replies: false };
    const query = { max_id: "9", exclude_replies: false } as PageQuery;

    await loader(client, shown, "posts")(query);

    assertEquals(calls, [["5", { max_id: "9", exclude_replies: true }]]);
});

Deno.test("the media tab keeps its own only_media and exclude_replies over the query's", async () => {
    const { client, calls } = recording();
    const shown = { id: "5", show_media_replies: false };
    const query = { max_id: "9", only_media: false, exclude_replies: false } as PageQuery;

    await loader(client, shown, "media")(query);

    assertEquals(calls, [["5", { max_id: "9", only_media: true, exclude_replies: true }]]);
});

Deno.test("the pinned posts keep pinned over the query's", async () => {
    const { client, calls } = recording();
    const query = { max_id: "9", pinned: false } as PageQuery;

    await pinnedLoader(client, account.id)(query);

    assertEquals(calls, [[account.id, { max_id: "9", pinned: true }]]);
});

Deno.test("the pinned posts are asked for with pinned", async () => {
    const { client, calls } = recording();

    const loaded = await pinnedLoader(client, account.id)({});

    assertEquals(loaded.map(({ id }) => id), ["7"]);
    assertEquals(calls, [[account.id, { pinned: true }]]);
});

Deno.test("opening a tab loads a feed without ids and catches up one with ids", async () => {
    const calls: string[] = [];
    const feed = (ids: readonly string[], loading = false) => ({
        ids,
        loading,
        catchUp: () => Promise.resolve(void calls.push("catchUp")),
        loadNewest: () => Promise.resolve(void calls.push("loadNewest")),
    });

    await openFeed(feed([]));
    await openFeed(feed(["1"]));

    assertEquals(calls, ["loadNewest", "catchUp"]);
});

Deno.test("opening a tab that is loading asks for nothing", async () => {
    const calls: string[] = [];
    const feed = (ids: readonly string[]) => ({
        ids,
        loading: true,
        catchUp: () => Promise.resolve(void calls.push("catchUp")),
        loadNewest: () => Promise.resolve(void calls.push("loadNewest")),
    });

    await openFeed(feed([]));
    await openFeed(feed(["1"]));

    assertEquals(calls, []);
});
