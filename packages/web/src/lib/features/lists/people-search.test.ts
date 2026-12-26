import { assertEquals } from "@std/assert";
import { importRunes } from "../../testing/runes.ts";
import { Store } from "../../store/store.ts";
import { openCalls, person, settle } from "./testing.ts";

const { PeopleSearch } = await importRunes<typeof import("./people-search.svelte.ts")>(
    import.meta.resolve("./people-search.svelte.ts"),
);
const { StoreState } = await importRunes<typeof import("../../store/state.svelte.ts")>(
    import.meta.resolve("../../store/state.svelte.ts"),
);

/** A search whose pauses and requests end when the test says. */
const setup = () => {
    const { call, open } = openCalls();
    const pauses: (() => void)[] = [];
    const store = new StoreState(new Store());
    const search = new PeopleSearch(
        { accounts: { search: call("search") } } as unknown as ConstructorParameters<
            typeof PeopleSearch
        >[0],
        store,
        { sleep: () => new Promise((end) => pauses.push(end)) },
    );

    /** Ends the pauses, so that the searches that still count are asked. */
    const pause = async () => {
        for (const end of pauses.splice(0)) end();
        await settle();
    };

    /** Answers the request `n` with the people of these ids. */
    const answer = async (n: number, ...ids: string[]) => {
        open("search")[n].done.resolve(ids.map(person));
        await settle();
    };

    const asked = () => open("search").map(({ args }) => args[0]);
    const found = () => search.results?.map(({ id }) => id);

    return { search, store, open, pause, answer, asked, found };
};

const query = (q: string) => ({ q, following: true, limit: 40 });

Deno.test("asks for followed people after a pause, for the last text only", async () => {
    const { search, store, pause, answer, asked, found } = setup();

    search.text = "a";
    search.text = " ann ";
    assertEquals([search.searching, asked()], [true, []]);
    await pause();
    await answer(0, "1");

    assertEquals(asked(), [query("ann")]);
    assertEquals([search.searching, found()], [false, ["1"]]);
    assertEquals(store.account("1")?.id, "1");
});

Deno.test("sends an emoji or a full address as typed", async () => {
    const { search, pause, asked } = setup();

    search.text = "🦀";
    await pause();
    search.text = "@ann@example.social";
    await pause();

    assertEquals(asked(), [query("🦀"), query("@ann@example.social")]);
});

Deno.test("text of only spaces clears the results at once and asks for nothing", async () => {
    const { search, pause, answer, asked, found } = setup();
    search.text = "ann";
    await pause();
    await answer(0, "1");

    search.text = "   ";

    assertEquals([found(), search.searching, search.failed], [undefined, false, false]);
    await pause();
    assertEquals(asked().length, 1);
});

Deno.test("keeps the last results while the next load, and drops a late answer", async () => {
    const { search, pause, answer, found } = setup();
    search.text = "ann";
    await pause();
    await answer(0, "1");

    search.text = "anne";
    await pause();
    search.text = "annie";
    await pause();
    assertEquals([found(), search.searching], [["1"], true]);

    await answer(2, "3");
    await answer(1, "2");

    assertEquals(found(), ["3"]);
});

Deno.test("text changed back to what was found shows it without waiting for another", async () => {
    const { search, pause, answer, asked, found } = setup();
    search.text = "ann";
    await pause();
    await answer(0, "1");
    search.text = "anne";
    await pause();

    search.text = "ann";
    await answer(1, "2");
    await pause();

    assertEquals([found(), search.searching, asked().length], [["1"], false, 2]);
});

Deno.test("says a search failed, and retrying searches again", async () => {
    const { search, open, pause, answer, found } = setup();
    search.text = "ann";
    await pause();
    open("search")[0].done.reject(new Error("offline"));
    await settle();
    assertEquals([search.failed, search.searching, found()], [true, false, undefined]);

    search.retry();
    assertEquals(search.failed, false);
    await pause();
    await answer(1, "1");

    assertEquals(found(), ["1"]);
});

Deno.test("asks for nothing once stopped", async () => {
    const { search, pause, asked } = setup();
    search.text = "ann";

    search.stop();
    await pause();

    assertEquals([asked(), search.searching], [[], false]);
});
