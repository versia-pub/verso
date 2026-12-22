import { assertEquals } from "@std/assert";
import type { Client, Status } from "../../api/mod.ts";
import { mediaAttachment, status } from "../../api/testing.ts";
import { Store } from "../../store/store.ts";
import type { App } from "../../ui/app-context.ts";
import { feedName } from "../profile/sources.ts";
import { showPosted } from "./posted.ts";

const noPage = () => Promise.resolve([]);

/** An app whose store has the profile feeds of the author `1`, each loaded with the status `old`. */
const setup = (loaded: readonly ("posts" | "replies" | "media")[]) => {
    const store = new Store();
    const feeds = new Map(
        (["posts", "replies", "media"] as const).map((tab) => [
            tab,
            store.feed(feedName("1", tab), noPage),
        ]),
    );
    for (const tab of loaded) feeds.get(tab)?.prepend("old");

    const app = {
        client: {} as Client,
        store: { store, feed: store.feed.bind(store) },
    } as unknown as Pick<App, "client" | "store">;

    return { app, feeds, ids: () => [...feeds].map(([tab, feed]) => `${tab}:${feed.ids}`) };
};

const posted = (fields: Partial<Status>): Status =>
    status({ id: "new", account: { ...status().account, id: "1" }, ...fields });

Deno.test("a post goes to the posts and replies of its author, and to Home", () => {
    const { app, ids } = setup(["posts", "replies", "media"]);

    showPosted(app, posted({}));

    assertEquals(ids(), ["posts:new,old", "replies:new,old", "media:old"]);
    assertEquals(app.store?.store.existingFeed("home")?.ids, ["new"]);
});

Deno.test("a reply goes to the replies only", () => {
    const { app, ids } = setup(["posts", "replies", "media"]);

    showPosted(app, posted({ in_reply_to_id: "9" }));

    assertEquals(ids(), ["posts:old", "replies:new,old", "media:old"]);
});

Deno.test("a post with media goes to the media tab too", () => {
    const { app, ids } = setup(["posts", "replies", "media"]);

    showPosted(app, posted({ media_attachments: [mediaAttachment()] }));

    assertEquals(ids(), ["posts:new,old", "replies:new,old", "media:new,old"]);
});

Deno.test("a reply with media goes to the media tab only if the author's shows replies", () => {
    const reply = (shows: boolean) =>
        posted({
            in_reply_to_id: "9",
            media_attachments: [mediaAttachment()],
            account: { ...status().account, id: "1", show_media_replies: shows },
        });
    const hidden = setup(["media"]);
    const shown = setup(["media"]);

    showPosted(hidden.app, reply(false));
    showPosted(shown.app, reply(true));

    assertEquals(hidden.ids(), ["posts:", "replies:", "media:old"]);
    assertEquals(shown.ids(), ["posts:", "replies:", "media:new,old"]);
});

Deno.test("a feed that never loaded is left alone, and none is made for an unopened one", () => {
    const { app, ids } = setup(["replies"]);

    showPosted(app, posted({}));

    assertEquals(ids(), ["posts:", "replies:new,old", "media:"]);
});

Deno.test("a feed that loaded empty gets the post, and one that failed to load doesn't", async () => {
    const { app, feeds, ids } = setup([]);
    await feeds.get("posts")?.loadNewest();
    const failed = app.store?.store.feed(
        feedName("2", "posts"),
        () => Promise.reject(new Error("down")),
    );
    await failed?.loadNewest();

    showPosted(app, posted({}));
    showPosted(app, posted({ id: "newer", account: { ...status().account, id: "2" } }));

    assertEquals(ids(), ["posts:new", "replies:", "media:"]);
    assertEquals(failed?.ids, []);
});

Deno.test("no feed is made for a profile that was never opened", () => {
    const store = new Store();
    const app = {
        client: {} as Client,
        store: { store, feed: store.feed.bind(store) },
    } as unknown as Pick<App, "client" | "store">;

    showPosted(app, posted({ media_attachments: [mediaAttachment()] }));

    for (const tab of ["posts", "replies", "media"] as const) {
        assertEquals(store.existingFeed(feedName("1", tab)), undefined);
    }
});

Deno.test("a post with no client adds nothing and doesn't throw", () => {
    const store = new Store();
    const app = {
        client: undefined,
        store: { store, feed: store.feed.bind(store) },
    } as unknown as Pick<App, "client" | "store">;

    showPosted(app, posted({}));

    assertEquals(store.status("new"), undefined);
    assertEquals(store.existingFeed("home"), undefined);
});

Deno.test("a post with no store doesn't throw", () => {
    const app = {
        client: {} as Client,
        store: undefined,
    } as unknown as Pick<App, "client" | "store">;

    showPosted(app, posted({}));
});

Deno.test("another author's feeds are left alone", () => {
    const { app, ids } = setup(["posts", "replies"]);

    showPosted(app, posted({ account: { ...status().account, id: "2" } }));

    assertEquals(ids(), ["posts:old", "replies:old", "media:"]);
});
