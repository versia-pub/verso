import { assertEquals, assertStrictEquals } from "@std/assert";
import type { Emoji, EmojiSection } from "./emoji-catalog.ts";
import { importRunes } from "../../testing/runes.ts";
import type { PickerSource } from "./picker-load.svelte.ts";

const { PickerLoader } = await importRunes<typeof import("./picker-load.svelte.ts")>(
    import.meta.resolve("./picker-load.svelte.ts"),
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

const emoji = (shortcode: string): Emoji => ({
    shortcode,
    label: shortcode,
    text: shortcode,
});
const section = (id: string): EmojiSection => ({ id, label: id, emoji: [emoji(id)] });

/** A catalog whose calls stay pending until the test settles them, in the order they were made. */
const fakeCatalog = () => {
    const sections: Deferred<EmojiSection[]>[] = [];
    const searches: { query: string; call: Deferred<Emoji[]> }[] = [];
    const source: PickerSource = {
        sections: () => {
            const call = deferred<EmojiSection[]>();
            sections.push(call);

            return call.promise;
        },
        search: (query) => {
            const call = deferred<Emoji[]>();
            searches.push({ query, call });

            return call.promise;
        },
    };

    return { source, sections, searches };
};

/** Lets the promise callbacks of a settled call run. */
const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

Deno.test("opening loads the sections once, and later opens keep them", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.open(catalog.source);
    catalog.sections[0].resolve([section("a")]);
    await settle();
    picker.open(catalog.source);

    assertEquals(picker.state.sections, [section("a")]);
    assertStrictEquals(picker.state.source, catalog.source);
    assertEquals(catalog.sections.length, 1);
});

Deno.test("a slow search that finishes after a newer one is ignored", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.search(catalog.source, "fa");
    picker.search(catalog.source, "fam");
    catalog.searches[1].call.resolve([emoji("family")]);
    await settle();
    catalog.searches[0].call.resolve([emoji("face")]);
    await settle();

    assertEquals(catalog.searches.map((search) => search.query), ["fa", "fam"]);
    assertEquals(picker.state.results, [emoji("family")]);
});

Deno.test("clearing the search while the sections are in flight keeps the sections and drops results", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.search(catalog.source, "fam");
    picker.search(catalog.source, "");
    catalog.searches[0].call.resolve([emoji("family")]);
    catalog.sections[0].resolve([section("a")]);
    await settle();

    assertEquals(picker.state.results, undefined);
    assertEquals(picker.state.sections, [section("a")]);
});

Deno.test("typing again before the sections load asks for the search and not the sections", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.open(catalog.source);
    picker.search(catalog.source, "fam");
    catalog.sections[0].resolve([section("a")]);
    await settle();

    assertEquals(picker.state.sections, undefined);

    catalog.searches[0].call.resolve([emoji("family")]);
    await settle();

    assertEquals(picker.state.results, [emoji("family")]);
});

Deno.test("opening during a load drops its result and starts the sections again", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.search(catalog.source, "fam");
    picker.open(catalog.source);
    catalog.searches[0].call.resolve([emoji("family")]);
    await settle();

    assertEquals(picker.state.results, undefined);

    catalog.sections[0].resolve([section("a")]);
    await settle();

    assertEquals(picker.state.sections, [section("a")]);
});

Deno.test("a failure shows, and retrying loads again and clears it", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.open(catalog.source);
    catalog.sections[0].reject();
    await settle();

    assertEquals(picker.state.failed, true);

    picker.retry(catalog.source, "");

    assertEquals(picker.state.failed, false);

    catalog.sections[1].resolve([section("a")]);
    await settle();

    assertEquals(picker.state.failed, false);
    assertEquals(picker.state.sections, [section("a")]);
});

Deno.test("retrying a search loads that search", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.search(catalog.source, " fam ");
    catalog.searches[0].call.reject();
    await settle();
    picker.retry(catalog.source, " fam ");
    catalog.searches[1].call.resolve([emoji("family")]);
    await settle();

    assertEquals(catalog.searches.map((search) => search.query), ["fam", "fam"]);
    assertEquals(picker.state.failed, false);
    assertEquals(picker.state.results, [emoji("family")]);
});

Deno.test("a failure of an older load is ignored", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.search(catalog.source, "fa");
    picker.search(catalog.source, "fam");
    catalog.searches[0].call.reject();
    await settle();

    assertEquals(picker.state.failed, false);

    catalog.searches[1].call.resolve([emoji("family")]);
    await settle();

    assertEquals(picker.state.failed, false);
    assertEquals(picker.state.results, [emoji("family")]);
});

Deno.test("a failure after the picker was opened again is ignored", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.open(catalog.source);
    picker.open(catalog.source);
    catalog.sections[0].reject();
    await settle();

    assertEquals(picker.state.failed, false);
});

Deno.test("with no catalog nothing loads", () => {
    const picker = new PickerLoader();

    picker.open(undefined);
    picker.search(undefined, "fam");
    picker.retry(undefined, "");

    assertEquals(picker.state.sections, undefined);
    assertEquals(picker.state.failed, false);
});

Deno.test("sections of another catalog are loaded again", async () => {
    const first = fakeCatalog();
    const second = fakeCatalog();
    const picker = new PickerLoader();

    picker.open(first.source);
    first.sections[0].resolve([section("a")]);
    await settle();
    picker.open(second.source);
    second.sections[0].resolve([section("b")]);
    await settle();

    assertStrictEquals(picker.state.source, second.source);
    assertEquals(picker.state.sections, [section("b")]);
});

Deno.test("opening drops the result of a search still in flight", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.open(catalog.source);
    catalog.sections[0].resolve([section("a")]);
    await settle();
    picker.search(catalog.source, "fam");
    picker.open(catalog.source);
    catalog.searches[0].call.resolve([emoji("family")]);
    await settle();

    assertEquals(picker.state.results, undefined);
});

Deno.test("opening clears the results of an earlier search", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.search(catalog.source, "fam");
    catalog.searches[0].call.resolve([emoji("family")]);
    await settle();

    assertEquals(picker.state.results, [emoji("family")]);

    picker.open(catalog.source);

    assertEquals(picker.state.results, undefined);
});

Deno.test("a new search clears the failure before it finishes", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.search(catalog.source, "fa");
    catalog.searches[0].call.reject();
    await settle();

    assertEquals(picker.state.failed, true);

    picker.search(catalog.source, "x");

    assertEquals(picker.state.failed, false);
});

Deno.test("a blank search drops the result of a search still in flight", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.open(catalog.source);
    catalog.sections[0].resolve([section("a")]);
    await settle();
    picker.search(catalog.source, "fam");
    picker.search(catalog.source, " ");
    catalog.searches[0].call.resolve([emoji("family")]);
    await settle();

    assertEquals(picker.state.results, undefined);
});

Deno.test("a blank search clears the results at once", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.search(catalog.source, "fam");
    catalog.searches[0].call.resolve([emoji("family")]);
    await settle();
    picker.search(catalog.source, "");

    assertEquals(picker.state.results, undefined);
});

Deno.test("opening again loads the sections again if the first load had none", async () => {
    const catalog = fakeCatalog();
    const picker = new PickerLoader();

    picker.open(catalog.source);
    catalog.sections[0].resolve([]);
    await settle();
    picker.open(catalog.source);

    assertEquals(catalog.sections.length, 2);
});
