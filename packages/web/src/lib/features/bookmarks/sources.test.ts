import { assertEquals } from "@std/assert";
import { createClient, type PageQuery, type Status } from "../../api/mod.ts";
import { status } from "../../api/testing.ts";
import type { Feed } from "../../store/feed.ts";
import { Store } from "../../store/store.ts";
import { BOOKMARKS, bookmarksLoader, dropUnbookmarked, openBookmarks } from "./sources.ts";

const URL_BASE = "https://social.example/api/v1/bookmarks";

/**
 * A server of bookmarks, paged as the real one: by bookmark ids, which only the links give. A
 * status in `hidden` is left out of its page, but the links still go by its bookmark.
 */
const server = (statusIds: readonly string[], limit = 2) => {
    let nextId = 100;
    /** Latest bookmarked first. */
    let bookmarks: { id: number; status: string }[] = [];
    const hidden = new Set<string>();
    const urls: string[] = [];
    let held: Promise<void> | undefined;

    /** Holds the answer to the next request until the returned function is called. */
    const hold = (): () => void => {
        const { promise, resolve } = Promise.withResolvers<void>();
        held = promise;

        return resolve;
    };

    const bookmark = (status: string): void => {
        bookmarks = [
            { id: nextId++, status },
            ...bookmarks.filter((row) => row.status !== status),
        ];
    };
    for (const id of statusIds.toReversed()) bookmark(id);

    const client = createClient("https://social.example", {
        fetch: async (input) => {
            const url = new URL(String(input));
            urls.push(url.href.slice(URL_BASE.length));
            const max = url.searchParams.get("max_id");
            const min = url.searchParams.get("min_id");
            const size = Number(url.searchParams.get("limit") ?? limit);
            const rows = min !== null
                ? bookmarks.filter((row) => row.id > Number(min)).slice(-size)
                : bookmarks.filter((row) => max === null || row.id < Number(max)).slice(0, size);
            const links = [
                rows.length >= size && `<${URL_BASE}?max_id=${rows.at(-1)?.id}>; rel="next"`,
                rows.length > 0 && `<${URL_BASE}?min_id=${rows[0].id}>; rel="prev"`,
            ].filter((link) => link !== false);
            const seen = rows.filter((row) => !hidden.has(row.status));

            const until = held;
            held = undefined;
            await until;

            return Response.json(
                seen.map((row) => status({ id: row.status, bookmarked: true })),
                links.length > 0 ? { headers: { link: links.join(", ") } } : {},
            );
        },
    });

    return { client, urls, hidden, bookmark, hold };
};

const idsOf = async (statuses: Promise<readonly Status[]>): Promise<string[]> =>
    (await statuses).map(({ id }) => id);

/** The loader behind a real feed of a store. */
const feedOn = (load: (query: PageQuery) => Promise<readonly Status[]>): Feed =>
    new Store().feed(BOOKMARKS, load, { parents: false, requeues: true });

/** Shows all of `feed`, with what came in, down to its end. */
const allOf = async (feed: Feed): Promise<readonly string[]> => {
    feed.showIncoming();
    while (!feed.done) await feed.loadOlder();

    return feed.ids;
};

Deno.test("older pages follow the links, whatever the order of the status ids", async () => {
    const { client, urls } = server(["3", "9", "1", "7", "5"]);
    const load = bookmarksLoader(client);

    const first = await idsOf(load({}));
    const second = await idsOf(load({ max_id: "9" }));
    const third = await idsOf(load({ max_id: "7" }));
    const end = await idsOf(load({ max_id: "5" }));

    assertEquals([first, second, third, end], [["3", "9"], ["1", "7"], ["5"], []]);
    assertEquals(urls, ["", "?max_id=103", "?max_id=101"]);
});

Deno.test("a full last page ends at the empty page it links to", async () => {
    const { client } = server(["1", "2"]);
    const load = bookmarksLoader(client);
    await load({});

    const end = await idsOf(load({ max_id: "2" }));

    assertEquals(end, []);
});

Deno.test("a page with nothing to see gives way to the older one", async () => {
    const { client, urls, hidden } = server(["1", "2", "3", "4", "5"]);
    for (const id of ["1", "2", "3", "4"]) hidden.add(id);
    const load = bookmarksLoader(client);

    const newest = await idsOf(load({}));

    assertEquals(newest, ["5"]);
    assertEquals(urls, ["", "?max_id=103", "?max_id=101"]);
});

Deno.test("an empty page in the middle gives way to the older one", async () => {
    const { client, hidden } = server(["1", "2", "3", "4", "5"]);
    hidden.add("3").add("4");
    const load = bookmarksLoader(client);
    await load({});

    const older = await idsOf(load({ max_id: "2" }));

    assertEquals(older, ["5"]);
});

Deno.test("newer pages give what was bookmarked since, then nothing", async () => {
    const { client, urls, bookmark } = server(["1", "2"]);
    const load = bookmarksLoader(client);
    await load({});
    bookmark("8");

    const since = await idsOf(load({ min_id: "1" }));
    const after = await idsOf(load({ min_id: "8" }));

    assertEquals([since, after], [["8"], []]);
    assertEquals(urls, ["", "?min_id=101", "?min_id=102"]);
});

Deno.test("a newer page with nothing to see gives way to the one after it", async () => {
    const { client, hidden, bookmark } = server(["1", "2"]);
    const load = bookmarksLoader(client);
    await load({});
    for (const id of ["6", "7", "8"]) bookmark(id);
    hidden.add("6").add("7");

    const since = await idsOf(load({ min_id: "1" }));

    assertEquals(since, ["8"]);
});

Deno.test("other query fields are passed on", async () => {
    const { client, urls } = server(["1", "2"]);

    const newest = await idsOf(bookmarksLoader(client)({ limit: 1 }));

    assertEquals([newest, urls], [["1"], ["?limit=1"]]);
});

Deno.test("an older page that arrives after the newest was loaded again isn't gone on from", async () => {
    const { client, bookmark, hold } = server(["1", "2", "3", "4", "5", "6"]);
    const load = bookmarksLoader(client);
    await load({});
    const release = hold();
    const late = load({ max_id: "2" });
    bookmark("8");
    await load({});
    release();
    await late;

    const older = await idsOf(load({ max_id: "1" }));

    assertEquals(older, ["2", "3"]);
});

Deno.test("of two loads of the newest page, paging goes on from the later", async () => {
    const { client, hold } = server(["1", "2", "3", "4", "5"]);
    const load = bookmarksLoader(client);
    const release = hold();
    const first = load({ limit: 1 });
    await load({ limit: 3 });
    release();
    await first;
    assertEquals(await idsOf(load({ max_id: "3" })), ["4", "5"]);
});

Deno.test("the last loaded status, bookmarked again, moves to the front and hides no older one", async () => {
    const { client, bookmark } = server(["1", "2", "3", "4", "5", "6"], 3);
    const feed = feedOn(bookmarksLoader(client));
    await feed.loadNewest();
    bookmark("3");

    await feed.catchUp();

    assertEquals(await allOf(feed), ["3", "1", "2", "4", "5", "6"]);
});

Deno.test("a feed that found nothing new still gets what is bookmarked later", async () => {
    const { client, bookmark } = server(["1", "2"]);
    const feed = feedOn(bookmarksLoader(client));
    await feed.loadNewest();
    await feed.catchUp();
    bookmark("8");

    await feed.catchUp();

    assertEquals(feed.incoming, ["8"]);
});

Deno.test("a refresh after statuses were bookmarked again gives the server's order", async () => {
    const { client, bookmark } = server(["1", "2", "3", "4", "5", "6", "7", "8"], 3);
    const feed = feedOn(bookmarksLoader(client));
    await feed.loadNewest();
    await feed.loadOlder();
    for (const id of ["4", "8", "9"]) bookmark(id);

    await feed.refresh();

    assertEquals(await allOf(feed), ["9", "8", "4", "1", "2", "3", "5", "6", "7"]);
});
Deno.test("a feed of bookmarks loads to the end, catches up and survives a removed tail", async () => {
    const { client, bookmark } = server(["5", "1", "4", "2", "3"]);
    const feed = feedOn(bookmarksLoader(client));
    await feed.loadNewest();
    await feed.loadOlder();
    feed.remove(["2"]);

    await feed.loadOlder();
    await feed.loadOlder();
    bookmark("8");
    await feed.catchUp();

    assertEquals([feed.ids, feed.incoming, feed.done], [["5", "1", "4", "3"], ["8"], true]);
    assertEquals([feed.error, feed.stale], [undefined, false]);
});

/** A feed of four bookmarks, of which the viewer has since removed two. */
const unbookmarked = async () => {
    const { client, urls } = server(["1", "2", "3", "4"], 4);
    const feed = feedOn(bookmarksLoader(client));
    await feed.loadNewest();
    const status = (id: string) =>
        id === "2" || id === "4" ? { bookmarked: false } : { bookmarked: true };

    return { feed, urls, status };
};

Deno.test("dropping takes only statuses known to be unbookmarked, shown or incoming", async () => {
    const { client, bookmark } = server(["1", "2", "3"], 3);
    const feed = feedOn(bookmarksLoader(client));
    await feed.loadNewest();
    bookmark("8");
    await feed.catchUp();
    const known: Record<string, { bookmarked: boolean }> = {
        "2": { bookmarked: false },
        "3": { bookmarked: true },
        "8": { bookmarked: false },
    };

    dropUnbookmarked(feed, (id) => known[id]);

    assertEquals([feed.ids, feed.incoming], [["1", "3"], []]);
});

Deno.test("opening drops the statuses no longer bookmarked, and catches up", async () => {
    const { feed, urls, status } = await unbookmarked();

    await openBookmarks(feed, status, false);

    assertEquals(feed.ids, ["1", "3"]);
    assertEquals(urls.length > 1, true);
});

Deno.test("opening by Back or Forward keeps the statuses no longer bookmarked", async () => {
    const { feed, status } = await unbookmarked();

    await openBookmarks(feed, status, true);

    assertEquals(feed.ids, ["1", "2", "3", "4"]);
});
