import { assertEquals } from "@std/assert";
import { status } from "../api/testing.ts";
import { feedKey } from "./keys.ts";
import { Store } from "./store.ts";

const none = () => Promise.resolve([]);

Deno.test("seeding a feed stores the saved statuses and shows them", () => {
    const store = new Store();
    const feed = store.feed("home", none);
    const saved = status({ id: "1" });

    store.seedFeed("home", [saved]);

    assertEquals(feed.ids, ["1"]);
    assertEquals(store.status("1"), saved);
});

Deno.test("seeding a feed stores the saved parents without showing them", () => {
    const store = new Store();
    const feed = store.feed("home", none);
    const parent = status({ id: "1" });

    store.seedFeed("home", [status({ id: "2", in_reply_to_id: "1" })], [parent]);

    assertEquals(feed.ids, ["2"]);
    assertEquals(store.status("1"), parent);
});

Deno.test("seeding a feed that doesn't exist stores nothing", () => {
    const store = new Store();

    store.seedFeed("home", [status({ id: "1" })], [status({ id: "0" })]);

    assertEquals(store.status("1"), undefined);
    assertEquals(store.status("0"), undefined);
    assertEquals(store.existingFeed("home"), undefined);
});

Deno.test("seeding a loaded feed doesn't overwrite a newer status", async () => {
    const store = new Store();
    const newer = status({ id: "1", content: "edited" });
    const feed = store.feed("home", () => Promise.resolve([newer]));
    await feed.loadNewest();

    store.seedFeed(
        "home",
        [status({ id: "1", content: "original" })],
        [status({ id: "1", content: "original parent" })],
    );

    assertEquals(store.status("1")?.content, "edited");
});

Deno.test("the saved parents are in the store by the time the seeded feed shows", () => {
    const store = new Store();
    store.feed("home", none);
    const seen: (string | undefined)[] = [];
    store.listen(feedKey("home"), () => seen.push(store.status("1")?.id));

    store.seedFeed("home", [status({ id: "2", in_reply_to_id: "1" })], [status({ id: "1" })]);

    assertEquals(seen, ["1"]);
});
