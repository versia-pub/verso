import { assertEquals } from "@std/assert";
import type { Account, PageQuery, Relationship } from "../../api/mod.ts";
import { account } from "../../../../../client-api/testing.ts";
import { Store } from "../../store/store.ts";
import { importRunes } from "../../testing/runes.ts";
import type { Page } from "../../load/paged-list.svelte.ts";

const { FollowList } = await importRunes<typeof import("./follow-list.svelte.ts")>(
    import.meta.resolve("./follow-list.svelte.ts"),
);

const accountOf = (id: string): Account => ({ ...account, id, username: `user${id}` });

/** A page of the accounts `ids`, followed by `rest` if there is one. */
const pageOf = (ids: string[], rest?: Page<Account>): Page<Account> => ({
    items: ids.map(accountOf),
    hasNext: rest !== undefined,
    next: () => Promise.resolve(rest),
});

type Options = {
    first?: Page<Account>;
    relationships?: (ids: readonly string[]) => Promise<readonly Relationship[]>;
};

const setup = ({ first = pageOf([]), relationships }: Options = {}) => {
    const store = new Store();
    const calls: { list: number; query?: PageQuery } = { list: 0 };
    const list = new FollowList({
        list: (query) => {
            calls.list++;
            calls.query = query;

            return Promise.resolve(first);
        },
        relationships,
        store,
    });

    return { list, store, calls };
};

Deno.test("the first page lists its accounts in order and puts them in the store", async () => {
    const { list, store, calls } = setup({ first: pageOf(["2", "1"], pageOf(["3"])) });

    await list.loadMore();

    assertEquals(calls.query, {});
    assertEquals(list.ids, ["2", "1"]);
    assertEquals(list.done, false);
    assertEquals(list.loading, false);
    assertEquals(store.account("2")?.id, "2");
});

Deno.test("the next page is fetched from the page and added after the first", async () => {
    const { list, calls } = setup({ first: pageOf(["1"], pageOf(["2"])) });

    await list.loadMore();
    await list.loadMore();

    assertEquals(list.ids, ["1", "2"]);
    assertEquals(list.done, true);
    assertEquals(calls.list, 1);
});

Deno.test("a call while a page loads joins it", async () => {
    const { list, calls } = setup({ first: pageOf(["1"], pageOf(["2"])) });

    const first = list.loadMore();
    const second = list.loadMore();

    assertEquals(list.loading, true);

    await Promise.all([first, second]);

    assertEquals(calls.list, 1);
    assertEquals(list.ids, ["1"]);
});

Deno.test("a page with no next is the end, and loading again asks for nothing", async () => {
    const { list, calls } = setup({ first: pageOf(["1"]) });

    await list.loadMore();
    await list.loadMore();

    assertEquals(list.done, true);
    assertEquals(calls.list, 1);
});

Deno.test("loadMore after the list is done fetches nothing", async () => {
    let nexts = 0;
    const last: Page<Account> = {
        items: [accountOf("2")],
        hasNext: false,
        next: () => {
            nexts++;

            return Promise.resolve(undefined);
        },
    };
    const { list, calls } = setup({ first: pageOf(["1"], last) });

    await list.loadMore();
    await list.loadMore();

    assertEquals(list.done, true);

    await list.loadMore();

    assertEquals(nexts, 0);
    assertEquals(calls.list, 1);
    assertEquals(list.ids, ["1", "2"]);
});

Deno.test("a next page that is missing ends the list", async () => {
    const { list } = setup({
        first: { items: [accountOf("1")], hasNext: true, next: () => Promise.resolve(undefined) },
    });

    await list.loadMore();

    assertEquals(list.done, false);

    await list.loadMore();

    assertEquals(list.done, true);
    assertEquals(list.ids, ["1"]);
});

Deno.test("loadMore resolves once the page's relationships are in the store", async () => {
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
        release = resolve;
    });
    const { list, store } = setup({
        first: pageOf(["1"]),
        relationships: async (ids) => {
            await released;

            return ids.map((id) => ({ id, following: true }) as Relationship);
        },
    });

    let settled = false;
    const loading = list.loadMore().then(() => {
        settled = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    assertEquals(settled, false);
    assertEquals(store.relationship("1"), undefined);

    release();
    await loading;

    assertEquals(store.relationship("1")?.following, true);
});

Deno.test("an empty list is done with no ids", async () => {
    const { list } = setup();

    await list.loadMore();

    assertEquals(list.ids, []);
    assertEquals(list.done, true);
});

Deno.test("a failed load sets the error, and loading again retries", async () => {
    const store = new Store();
    let fail = true;
    const list = new FollowList({
        list: () => fail ? Promise.reject(new Error("down")) : Promise.resolve(pageOf(["1"])),
        store,
    });

    await list.loadMore();

    assertEquals(list.error, "down");
    assertEquals(list.done, false);

    fail = false;
    await list.loadMore();

    assertEquals(list.error, undefined);
    assertEquals(list.ids, ["1"]);
});

Deno.test("an account on two pages is listed once", async () => {
    const { list } = setup({ first: pageOf(["1", "2"], pageOf(["2", "3"])) });

    await list.loadMore();
    await list.loadMore();

    assertEquals(list.ids, ["1", "2", "3"]);
});

Deno.test("relationships are fetched for each page when the api has them", async () => {
    const asked: (readonly string[])[] = [];
    const { list, store } = setup({
        first: pageOf(["1", "2"], pageOf(["3"])),
        relationships: (ids) => {
            asked.push(ids);

            return Promise.resolve(ids.map((id) => ({ id, following: true }) as Relationship));
        },
    });

    await list.loadMore();
    await list.loadMore();

    assertEquals(asked, [["1", "2"], ["3"]]);
    assertEquals(store.relationship("3")?.following, true);
});

Deno.test("running the task again with every row related fetches nothing", async () => {
    let asked = 0;
    const { list } = setup({
        first: pageOf(["1"]),
        relationships: (ids) => {
            asked++;

            return Promise.resolve(ids.map((id) => ({ id }) as Relationship));
        },
    });
    await list.loadMore();

    await list.relationships?.run();

    assertEquals(asked, 1);
    assertEquals(list.relationships?.status, "ready");
});

Deno.test("no relationships are fetched without the call or for an empty page", async () => {
    let asked = 0;
    const empty = setup({
        relationships: () => {
            asked++;

            return Promise.resolve([]);
        },
    });

    await empty.list.loadMore();

    assertEquals(asked, 0);

    const signedOut = setup({ first: pageOf(["1"]) });

    await signedOut.list.loadMore();

    assertEquals(signedOut.list.ids, ["1"]);
});

Deno.test("a failed relationships fetch lists the accounts and shows in the task", async () => {
    const { list } = setup({
        first: pageOf(["1"]),
        relationships: () => Promise.reject(new Error("down")),
    });

    await list.loadMore();

    assertEquals(list.ids, ["1"]);
    assertEquals(list.error, undefined);
    assertEquals(list.relationships?.status, "failed");
});

Deno.test("running the task again fetches only the ids that failed", async () => {
    const asked: (readonly string[])[] = [];
    let fail = false;
    const { list, store } = setup({
        first: pageOf(["1"], pageOf(["2"])),
        relationships: (ids) => {
            asked.push(ids);
            if (fail) return Promise.reject(new Error("down"));

            return Promise.resolve(ids.map((id) => ({ id, following: true }) as Relationship));
        },
    });

    await list.loadMore();

    fail = true;
    await list.loadMore();

    assertEquals(list.relationships?.status, "failed");

    fail = false;
    await list.relationships?.run();

    assertEquals(asked, [["1"], ["2"], ["2"]]);
    assertEquals(list.relationships?.status, "ready");
    assertEquals(store.relationship("2")?.following, true);
});

Deno.test("a page loaded while a retry is in flight is related too", async () => {
    const held = Promise.withResolvers<void>();
    const asked: (readonly string[])[] = [];
    const { list, store } = setup({
        first: pageOf(["1"], pageOf(["2"])),
        relationships: async (ids) => {
            asked.push(ids);
            if (asked.length === 1) throw new Error("down");
            if (asked.length === 2) await held.promise;

            return ids.map((id) => ({ id, following: true }) as Relationship);
        },
    });
    await list.loadMore();

    const retry = list.relationships?.run();
    const more = list.loadMore();
    held.resolve();
    await Promise.all([retry, more]);

    assertEquals(asked, [["1"], ["1"], ["2"]]);
    assertEquals(store.relationship("1")?.following, true);
    assertEquals(store.relationship("2")?.following, true);
});

Deno.test("without a relationships call the list has no task", () => {
    const { list } = setup();

    assertEquals(list.relationships, undefined);
});
