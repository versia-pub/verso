import { assertEquals } from "@std/assert";
import { importRunes } from "../testing/runes.ts";
import type { Page } from "./paged-list.svelte.ts";

const { PagedList } = await importRunes<typeof import("./paged-list.svelte.ts")>(
    import.meta.resolve("./paged-list.svelte.ts"),
);

type Item = { readonly id: string };

/** A page of the items `ids`, followed by `rest` if there is one. */
const pageOf = (ids: string[], rest?: Page<Item>): Page<Item> => ({
    items: ids.map((id) => ({ id })),
    hasNext: rest !== undefined,
    next: () => Promise.resolve(rest),
});

const idsOf = (list: { items: readonly Item[] }): string[] => list.items.map(({ id }) => id);

const setup = (first: Page<Item>, accept?: (items: readonly Item[]) => readonly Item[]) => {
    const calls = { first: 0 };
    const list = new PagedList(() => {
        calls.first++;

        return Promise.resolve(first);
    }, accept);

    return { list, calls };
};

Deno.test("a list has nothing until it loads", () => {
    const { list, calls } = setup(pageOf(["1"]));

    assertEquals(
        [list.items, list.loading, list.done, list.error, list.started, calls.first],
        [[], false, false, undefined, false, 0],
    );
});

Deno.test("the first page lists its items in order and starts the list", async () => {
    const { list } = setup(pageOf(["2", "1"], pageOf(["3"])));

    const loading = list.loadMore();

    assertEquals(list.loading, true);

    await loading;

    assertEquals(idsOf(list), ["2", "1"]);
    assertEquals([list.loading, list.done, list.started], [false, false, true]);
});

Deno.test("the next page is added after the first without asking for the first again", async () => {
    const { list, calls } = setup(pageOf(["1"], pageOf(["2"])));

    await list.loadMore();
    await list.loadMore();

    assertEquals(idsOf(list), ["1", "2"]);
    assertEquals(list.done, true);
    assertEquals(calls.first, 1);
});

Deno.test("an item on two pages is listed once", async () => {
    const { list } = setup(pageOf(["1", "2"], pageOf(["2", "3"])));

    await list.loadMore();
    await list.loadMore();

    assertEquals(idsOf(list), ["1", "2", "3"]);
});

Deno.test("a page with no next is the end, and loading again asks for nothing", async () => {
    let nexts = 0;
    const { list, calls } = setup({
        items: [{ id: "1" }],
        hasNext: false,
        next: () => {
            nexts++;

            return Promise.resolve(undefined);
        },
    });

    await list.loadMore();
    await list.loadMore();

    assertEquals(list.done, true);
    assertEquals([calls.first, nexts], [1, 0]);
    assertEquals(idsOf(list), ["1"]);
});

Deno.test("a next page that is missing ends the list", async () => {
    const { list } = setup({
        items: [{ id: "1" }],
        hasNext: true,
        next: () => Promise.resolve(undefined),
    });

    await list.loadMore();

    assertEquals(list.done, false);

    await list.loadMore();

    assertEquals(list.done, true);
    assertEquals(idsOf(list), ["1"]);
});

Deno.test("a missing next page is not an error", async () => {
    const { list } = setup({
        items: [{ id: "1" }],
        hasNext: true,
        next: () => Promise.resolve(undefined),
    });

    await list.loadMore();
    await list.loadMore();

    assertEquals([list.done, list.error], [true, undefined]);
});

Deno.test("an empty first page is done and started", async () => {
    const { list } = setup(pageOf([]));

    await list.loadMore();

    assertEquals([list.items, list.done, list.started], [[], true, true]);
});

Deno.test("a call while a page loads joins it", async () => {
    const { list, calls } = setup(pageOf(["1"], pageOf(["2"])));

    const first = list.loadMore();
    const second = list.loadMore();
    await Promise.all([first, second]);

    assertEquals(calls.first, 1);
    assertEquals(idsOf(list), ["1"]);
});

Deno.test("a failed load shows its message, and loading again continues from the same page", async () => {
    const second = pageOf(["2"]);
    let fail = false;
    const first: Page<Item> = {
        items: [{ id: "1" }],
        hasNext: true,
        next: () => fail ? Promise.reject(new Error("down")) : Promise.resolve(second),
    };
    const { list, calls } = setup(first);
    await list.loadMore();

    fail = true;
    await list.loadMore();

    assertEquals(list.error, "down");
    assertEquals([list.loading, list.done], [false, false]);
    assertEquals(idsOf(list), ["1"]);

    fail = false;
    const retry = list.loadMore();

    assertEquals(list.error, undefined);

    await retry;

    assertEquals(idsOf(list), ["1", "2"]);
    assertEquals(calls.first, 1);
});

Deno.test("a failed first page leaves the list not started, and loading again retries it", async () => {
    let fail = true;
    const list = new PagedList<Item>(() =>
        fail ? Promise.reject(new Error("down")) : Promise.resolve(pageOf(["1"]))
    );

    await list.loadMore();

    assertEquals([list.error, list.started], ["down", false]);

    fail = false;
    await list.loadMore();

    assertEquals([list.error, list.started, idsOf(list)], [undefined, true, ["1"]]);
});

Deno.test("accept sees each page before it is listed and keeps only what it returns", async () => {
    const seen: string[][] = [];
    const { list } = setup(pageOf(["1", "2"], pageOf(["3", "4"])), (items) => {
        seen.push(items.map(({ id }) => id));

        return items.filter(({ id }) => id !== "2" && id !== "3");
    });

    await list.loadMore();
    await list.loadMore();

    assertEquals(seen, [["1", "2"], ["3", "4"]]);
    assertEquals(idsOf(list), ["1", "4"]);
});

Deno.test("the owner may replace the items, and a later page adds to them", async () => {
    const { list } = setup(pageOf(["1", "2"], pageOf(["3"])));
    await list.loadMore();

    list.items = list.items.filter(({ id }) => id !== "1");
    await list.loadMore();

    assertEquals(idsOf(list), ["2", "3"]);
});
