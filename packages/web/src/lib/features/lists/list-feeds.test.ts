import { assertEquals } from "@std/assert";
import type { List } from "../../api/mod.ts";
import { type ListChange, ListFeedChanges } from "./list-feeds.ts";

const shown: List = { id: "7", title: "Kitchen", replies_policy: "list", exclusive: false };
const hidden: List = { ...shown, exclusive: true };

/** Feeds that are all `loaded` or not, and the names of those loaded again. */
const feeds = (state = { loaded: true, loading: false }) => {
    const again: string[] = [];
    const existingFeed = (name: string) => ({
        ...state,
        loadNewest: () => {
            again.push(name);

            return Promise.resolve();
        },
    });

    return { again, existingFeed };
};

/** What loads again once the server has taken `changes` to `list`. */
const after = async (list: List | undefined, ...changes: ListChange[]): Promise<string[]> => {
    const noted = new ListFeedChanges();
    for (const change of changes) noted.note(change, Promise.resolve());
    const held = feeds();
    await noted.reload("7", () => list, held);

    return held.again;
};

Deno.test("a list that nothing changed loads no timeline", async () => {
    assertEquals(await after(hidden), []);
});

Deno.test("new members load the list, and Home too when the list is hidden from it", async () => {
    assertEquals(await after(shown, "members"), ["list:7"]);
    assertEquals(await after(hidden, "members"), ["list:7", "home"]);
});

Deno.test("another choice of replies loads only the list", async () => {
    assertEquals(await after(hidden, "replies"), ["list:7"]);
});

Deno.test("hiding the list or showing it again loads Home", async () => {
    assertEquals(await after(shown, "exclusive"), ["home"]);
});

Deno.test("a list that is gone loads Home alone", async () => {
    assertEquals(await after(undefined, "members", "exclusive"), ["home"]);
});

Deno.test("waits for a change on its way, and leaves out one the server refuses", async () => {
    const noted = new ListFeedChanges();
    const taken = Promise.withResolvers<void>();
    const refused = Promise.withResolvers<void>();
    noted.note("replies", taken.promise);
    noted.note("exclusive", refused.promise);
    const held = feeds();

    const done = noted.reload("7", () => shown, held);
    refused.reject(new Error("refused"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const early = [...held.again];
    taken.resolve();
    await done;

    assertEquals(early, []);
    assertEquals(held.again, ["list:7"]);
});

Deno.test("loads a feed still loading again, and leaves one never asked for", async () => {
    const noted = new ListFeedChanges();
    noted.note("members", Promise.resolve());
    const loading = feeds({ loaded: false, loading: true });
    const idle = feeds({ loaded: false, loading: false });

    await noted.reload("7", () => shown, loading);
    await noted.reload("7", () => shown, idle);

    assertEquals(loading.again, ["list:7"]);
    assertEquals(idle.again, []);
});
