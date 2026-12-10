import { assertEquals } from "@std/assert";
import type { EmojiSection, PickerEmoji } from "./emoji-catalog.ts";
import type { EmojiState } from "./emoji-state.svelte.ts";
import type { PickerSource } from "./picker-load.ts";
import { recentId } from "./picker-view.ts";
import type { EmojiSuggestion } from "./suggestions.ts";
import { settle } from "../../live/testing.ts";
import { importRunes } from "../../testing/runes.ts";

const { PickerState } = await importRunes<typeof import("./picker-state.svelte.ts")>(
    import.meta.resolve("./picker-state.svelte.ts"),
);

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: () => void };

const deferred = <T>(): Deferred<T> => {
    let resolve!: (value: T) => void;
    let reject!: () => void;
    const promise = new Promise<T>((yes, no) => {
        resolve = yes;
        reject = () => no(new Error("failed"));
    });

    return { promise, resolve, reject };
};

const emoji = (shortcode: string): PickerEmoji => ({
    shortcode,
    label: shortcode,
    text: shortcode,
});
const section = (id: string, count: number): EmojiSection => ({
    id,
    label: id.toUpperCase(),
    emoji: Array.from({ length: count }, (_, index) => emoji(`${id}${index}`)),
});
const suggestion = (shortcode: string): EmojiSuggestion => ({
    kind: "emoji",
    shortcode,
    text: `:${shortcode}:`,
});

/** A catalog whose calls stay pending until the test settles them, in the order they were made. */
const fakeCatalog = () => {
    const sections: Deferred<EmojiSection[]>[] = [];
    const searches: { query: string; call: Deferred<PickerEmoji[]> }[] = [];
    const source: PickerSource = {
        sections: () => {
            const call = deferred<EmojiSection[]>();
            sections.push(call);

            return call.promise;
        },
        search: (query) => {
            const call = deferred<PickerEmoji[]>();
            searches.push({ query, call });

            return call.promise;
        },
    };

    return { source, sections, searches };
};

type Catalog = ReturnType<typeof fakeCatalog>;

/** A picker over a catalog, 2 columns wide, whose recent emoji and catalog the test can change. */
const world = () => {
    const catalog = fakeCatalog();
    const state: { catalog: Catalog; recent: EmojiSuggestion[] } = { catalog, recent: [] };
    const fake = {
        get catalog() {
            return state.catalog.source;
        },
        get recent() {
            return state.recent;
        },
    } as unknown as EmojiState;
    const picker = new PickerState(() => fake);
    picker.columns = 2;

    return { picker, catalog, state };
};

/** A picker that has loaded sections a (3 emoji) and b (2), which at 2 columns are the items
 * heading a, row, row, heading b, row. */
const loaded = async () => {
    const app = world();
    app.picker.open();
    app.catalog.sections[0].resolve([section("a", 3), section("b", 2)]);
    await settle();

    return app;
};

/** A picker showing 5 results, which at 2 columns are 3 rows. */
const searched = async () => {
    const app = await loaded();
    app.picker.search("fa");
    app.catalog.searches[0].call.resolve([...section("r", 5).emoji]);
    await settle();

    return app;
};

Deno.test("before anything has loaded the picker is loading, with a message", () => {
    const { picker } = world();

    picker.open();

    assertEquals(picker.loading, true);
    assertEquals(picker.failed, false);
    assertEquals(picker.empty, false);
    assertEquals(picker.status, "Loading emoji…");
    assertEquals(picker.sections, []);
});

Deno.test("once the sections load the picker is not loading and says nothing", async () => {
    const { picker } = await loaded();

    assertEquals(picker.loading, false);
    assertEquals(picker.status, "");
    assertEquals(picker.sections.map(({ id }) => id), ["a", "b"]);
});

Deno.test("while a search loads the picker is loading, though the sections are loaded", async () => {
    const { picker } = await loaded();

    picker.search("fa");

    assertEquals(picker.searching, true);
    assertEquals(picker.loading, true);
    assertEquals(picker.status, "Loading emoji…");
});

Deno.test("results are counted for a screen reader", async () => {
    const { picker } = await searched();

    assertEquals(picker.loading, false);
    assertEquals(picker.empty, false);
    assertEquals(picker.status, "5 emoji found");
});

Deno.test("one result is one emoji found", async () => {
    const { picker, catalog } = await loaded();

    picker.search("fa");
    catalog.searches[0].call.resolve([emoji("family")]);
    await settle();

    assertEquals(picker.status, "1 emoji found");
});

Deno.test("a search with no match is empty, and the message has the query trimmed", async () => {
    const { picker, catalog } = await loaded();

    picker.search("  zzz ");
    catalog.searches[0].call.resolve([]);
    await settle();

    assertEquals(picker.empty, true);
    assertEquals(picker.loading, false);
    assertEquals(picker.status, "No emoji match “zzz”.");
});

Deno.test("a failed load is failed, not loading or empty, and says nothing", async () => {
    const { picker, catalog } = await loaded();

    picker.search("fa");
    catalog.searches[0].call.reject();
    await settle();

    assertEquals(picker.failed, true);
    assertEquals(picker.loading, false);
    assertEquals(picker.empty, false);
    assertEquals(picker.status, "");
});

Deno.test("a failure while the sections load is failed too, and a retry loads them", async () => {
    const { picker, catalog } = world();

    picker.open();
    catalog.sections[0].reject();
    await settle();

    assertEquals(picker.failed, true);
    assertEquals(picker.loading, false);

    picker.retry();
    catalog.sections[1].resolve([section("a", 1)]);
    await settle();

    assertEquals(picker.failed, false);
    assertEquals(picker.sections.map(({ id }) => id), ["a"]);
});

Deno.test("retrying clears the failure, loads again, and then shows the result", async () => {
    const { picker, catalog } = await loaded();
    picker.search("fa");
    catalog.searches[0].call.reject();
    await settle();

    picker.retry();

    assertEquals(picker.failed, false);
    assertEquals(picker.loading, true);

    catalog.searches[1].call.resolve([emoji("family")]);
    await settle();

    assertEquals(catalog.searches.map(({ query }) => query), ["fa", "fa"]);
    assertEquals(picker.status, "1 emoji found");
});

Deno.test("the recent emoji are the first section, and none is added without them", async () => {
    const { picker, state, catalog } = world();
    state.recent = [suggestion("x")];

    picker.open();
    catalog.sections[0].resolve([section("a", 1)]);
    await settle();

    assertEquals(picker.sections.map(({ id }) => id), [recentId, "a"]);
    assertEquals(picker.sections[0].emoji.map(({ shortcode }) => shortcode), ["x"]);

    state.recent = [];
    picker.open();

    assertEquals(picker.sections.map(({ id }) => id), ["a"]);
});

Deno.test("sections that came from another catalog are not shown", async () => {
    const { picker, state } = await loaded();

    state.catalog = fakeCatalog();

    assertEquals(picker.sections, []);
    assertEquals(picker.loading, true);

    picker.open();
    state.catalog.sections[0].resolve([section("c", 1)]);
    await settle();

    assertEquals(picker.sections.map(({ id }) => id), ["c"]);
});

Deno.test("there are no rows while the list has no columns", async () => {
    const { picker } = await loaded();

    picker.columns = 0;

    assertEquals(picker.rows.items, []);
    assertEquals(picker.rows.headings.size, 0);

    picker.columns = 2;

    assertEquals(picker.rows.items.length, 5);
    assertEquals([...picker.rows.headings], [["a", 0], ["b", 3]]);
});

Deno.test("searching lists the results as rows without headings", async () => {
    const { picker } = await searched();

    assertEquals(picker.rows.items.map(({ kind }) => kind), ["row", "row", "row"]);
    assertEquals(picker.rows.headings.size, 0);
});

Deno.test("browsing has no cell until one is pointed at", async () => {
    const { picker } = await loaded();

    assertEquals(picker.cell, undefined);

    picker.point(4, 1);

    assertEquals(picker.cell?.emoji.shortcode, "b1");
    assertEquals(picker.cell?.key, "b:0");
    assertEquals([picker.cell?.index, picker.cell?.col], [4, 1]);
});

Deno.test("a search starts on its best result", async () => {
    const { picker } = await searched();

    assertEquals(picker.cell?.emoji.shortcode, "r0");
    assertEquals([picker.cell?.index, picker.cell?.col], [0, 0]);
});

Deno.test("pointing at a heading or past the end of a row makes no cell", async () => {
    const { picker } = await loaded();

    picker.point(0, 0);

    assertEquals(picker.cell, undefined);

    picker.point(2, 1);

    assertEquals(picker.cell, undefined);
});

Deno.test("pointing at another cell of the same row moves there", async () => {
    const { picker } = await loaded();
    picker.point(1, 0);

    picker.point(1, 1);

    assertEquals(picker.cell?.emoji.shortcode, "a1");
});

Deno.test("opening again has no cell, though the sections are the same", async () => {
    const { picker } = await loaded();
    picker.point(4, 1);

    picker.open();

    assertEquals(picker.cell, undefined);
});

Deno.test("typing on goes back to the best result before the new ones arrive", async () => {
    const { picker } = await searched();
    picker.point(2, 0);

    picker.search("fam");

    assertEquals(picker.cell?.emoji.shortcode, "r0");
});

Deno.test("pointing at a cell of a search moves off the best result", async () => {
    const { picker } = await searched();

    picker.point(2, 0);

    assertEquals(picker.cell?.emoji.shortcode, "r4");
});

Deno.test("the browsing cell is dropped when the columns change", async () => {
    const { picker } = await loaded();
    picker.point(4, 1);

    picker.columns = 3;

    assertEquals(picker.cell, undefined);
});

Deno.test("the search cell goes back to the best result when the columns change", async () => {
    const { picker } = await searched();
    picker.point(2, 0);

    picker.columns = 3;

    assertEquals(picker.cell?.emoji.shortcode, "r0");
});

Deno.test("a new search drops the cell and starts on its best result", async () => {
    const { picker, catalog } = await searched();
    picker.point(2, 0);

    picker.search("b");
    catalog.searches[1].call.resolve([...section("s", 3).emoji]);
    await settle();

    assertEquals(picker.cell?.emoji.shortcode, "s0");
});

Deno.test("results that arrive after the cell was pointed at drop it", async () => {
    const { picker, catalog } = await loaded();
    picker.search("b");
    catalog.searches[0].call.resolve([...section("s", 3).emoji]);
    await settle();
    picker.point(0, 1);

    picker.retry();
    catalog.searches[1].call.resolve([...section("t", 3).emoji]);
    await settle();

    assertEquals(picker.cell?.emoji.shortcode, "t0");
});

Deno.test("the first move from no cell lands on the first emoji, past the heading", async () => {
    const { picker } = await loaded();

    assertEquals(picker.move("ArrowDown"), 1);
    assertEquals(picker.cell?.emoji.shortcode, "a0");
});

Deno.test("the arrows move along a row, and past its end onto the next row", async () => {
    const { picker } = await loaded();
    picker.point(1, 0);

    assertEquals(picker.move("ArrowRight"), 1);
    assertEquals(picker.cell?.emoji.shortcode, "a1");
    assertEquals(picker.move("ArrowRight"), 2);
    assertEquals(picker.cell?.emoji.shortcode, "a2");
    assertEquals(picker.move("ArrowLeft"), 1);
    assertEquals(picker.cell?.emoji.shortcode, "a1");
});

Deno.test("a move across a heading gives the item's index, headings counted", async () => {
    const { picker } = await loaded();
    picker.point(2, 0);

    assertEquals(picker.move("ArrowRight"), 4);
    assertEquals(picker.cell?.emoji.shortcode, "b0");
    assertEquals(picker.move("ArrowLeft"), 2);
    assertEquals(picker.move("ArrowDown"), 4);
    assertEquals(picker.move("ArrowUp"), 2);
});

Deno.test("up and down keep the column as far as the row reaches", async () => {
    const { picker } = await loaded();
    picker.point(4, 1);

    assertEquals(picker.move("ArrowUp"), 2);
    assertEquals([picker.cell?.index, picker.cell?.col], [2, 0]);
});

Deno.test("home and end go to the ends of the row", async () => {
    const { picker } = await loaded();
    picker.point(1, 0);

    assertEquals(picker.move("End"), 1);
    assertEquals(picker.cell?.col, 1);
    assertEquals(picker.move("Home"), 1);
    assertEquals(picker.cell?.col, 0);
});

Deno.test("a move at an edge, or by another key, returns nothing and stays", async () => {
    const { picker } = await loaded();
    picker.point(1, 0);

    assertEquals(picker.move("ArrowUp"), undefined);
    assertEquals(picker.move("ArrowLeft"), undefined);
    assertEquals(picker.move("x"), undefined);
    assertEquals([picker.cell?.index, picker.cell?.col], [1, 0]);

    picker.point(4, 1);

    assertEquals(picker.move("ArrowDown"), undefined);
    assertEquals(picker.move("ArrowRight"), undefined);
    assertEquals([picker.cell?.index, picker.cell?.col], [4, 1]);
});

Deno.test("a move through search results has no headings to skip", async () => {
    const { picker } = await searched();

    assertEquals(picker.move("ArrowDown"), 1);
    assertEquals(picker.cell?.emoji.shortcode, "r2");
    assertEquals(picker.move("ArrowDown"), 2);
    assertEquals(picker.cell?.emoji.shortcode, "r4");
});

Deno.test("a move with no rows returns nothing", async () => {
    const { picker, catalog } = await loaded();

    picker.columns = 0;

    assertEquals(picker.move("ArrowDown"), undefined);

    picker.columns = 2;
    picker.search("zz");
    catalog.searches[0].call.resolve([]);
    await settle();

    assertEquals(picker.move("ArrowDown"), undefined);
    assertEquals(picker.cell, undefined);
});

Deno.test("open starts from the top: no query, no cell", async () => {
    const { picker } = await loaded();
    picker.search("fa");
    picker.point(1, 0);

    picker.open();

    assertEquals(picker.query, "");
    assertEquals(picker.searching, false);
    assertEquals(picker.cell, undefined);
});

Deno.test("open takes the recent emoji as they are then, and not as they change", async () => {
    const { picker, state } = await loaded();
    state.recent = [suggestion("x")];

    picker.open();

    assertEquals(picker.sections.map(({ id }) => id), [recentId, "a", "b"]);

    state.recent = [suggestion("x"), suggestion("y")];

    assertEquals(picker.sections[0].emoji.map(({ shortcode }) => shortcode), ["x"]);

    picker.open();

    assertEquals(picker.sections[0].emoji.map(({ shortcode }) => shortcode), ["x", "y"]);
});

Deno.test("an empty search goes back to the sections without loading them again", async () => {
    const { picker, catalog } = await searched();
    picker.point(2, 0);

    picker.search("  ");

    assertEquals(picker.searching, false);
    assertEquals(picker.loading, false);
    assertEquals(picker.sections.map(({ id }) => id), ["a", "b"]);
    assertEquals(picker.cell, undefined);
    assertEquals(catalog.sections.length, 1);
});
