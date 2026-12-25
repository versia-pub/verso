import { assertEquals, assertNotStrictEquals, assertStrictEquals } from "@std/assert";
import { createClient } from "../../api/mod.ts";
import { tag } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { Store } from "../../store/store.ts";
import { importRunes } from "../../testing/runes.ts";

const { SearchState } = await importRunes<typeof import("./search-state.svelte.ts")>(
    import.meta.resolve("./search-state.svelte.ts"),
);
const { StoreState } = await importRunes<typeof import("../../store/state.svelte.ts")>(
    import.meta.resolve("../../store/state.svelte.ts"),
);
const { derive, inRoot, observe } = await importRunes<
    typeof import("../../testing/root.svelte.ts")
>(
    import.meta.resolve("../../testing/root.svelte.ts"),
);

type Kind = "accounts" | "hashtags" | "statuses";

/** A request the server hasn't answered. */
type Call = {
    readonly kind: Kind;
    readonly params: URLSearchParams;
    readonly signal: AbortSignal | undefined;
    /** Answers with one result named after the query, or with `count` of them. */
    answer(count?: number): void;
    fail(): void;
};

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const resultsOf = (kind: Kind, q: string, count: number): unknown[] => {
    const each = {
        accounts: { ...account, id: q },
        hashtags: tag({ id: q, name: q }),
        statuses: undefined,
    }[kind];

    return Array.from({ length: count }, () => each);
};

const setup = ({ signedIn = true } = {}) => {
    const calls: Call[] = [];
    const pauses: { readonly ms: number; end(): void }[] = [];
    const client = createClient("https://social.example", {
        fetch: (input, init) => {
            const url = new URL(input instanceof Request ? input.url : input);
            if (url.pathname.endsWith("/relationships")) return Promise.resolve(Response.json([]));

            const params = url.searchParams;
            const kind = params.get("type") as Kind;
            const reply = Promise.withResolvers<Response>();
            calls.push({
                kind,
                params,
                signal: init?.signal ?? undefined,
                answer: (count = 1) =>
                    reply.resolve(Response.json({
                        accounts: [],
                        statuses: [],
                        hashtags: [],
                        [kind]: resultsOf(kind, params.get("q") ?? "", count),
                    })),
                fail: () => reply.resolve(Response.json({ error: "down" }, { status: 500 })),
            });

            return reply.promise;
        },
    });
    const store = new StoreState(new Store());
    const current: { client: typeof client | undefined } = { client };
    const state = new SearchState({
        client: () => current.client,
        store: () => store,
        signedIn: () => signedIn,
        origin: "https://social.example",
        domain: () => "social.example",
        sleep: (ms) => new Promise((end) => pauses.push({ ms, end })),
    });

    /** Ends the pauses, so that the searches still wanted are sent. */
    const pass = async (): Promise<void> => {
        for (const pause of pauses.splice(0)) pause.end();
        await settle();
    };
    /** Types `text`, waits out the pause and answers what was asked. */
    const search = async (text: string): Promise<void> => {
        const from = calls.length;
        state.type(text);
        await pass();
        for (const call of calls.slice(from)) call.answer();
        await settle();
    };
    const sent = (from = 0): string[] =>
        calls.slice(from).map(({ kind, params }) => `${kind} ${params.get("q")}`);

    return { state, store, client, current, calls, pauses, pass, search, sent };
};

Deno.test("typing opens and searches after a pause, only for the last text", async () => {
    const { state, calls, pauses, pass, sent } = setup();

    state.type("li");
    state.type("lin");

    assertEquals([state.open, state.text, state.searching], [true, "lin", true]);
    assertEquals(pauses.map(({ ms }) => ms), [150, 150]);
    assertEquals(calls.length, 0);

    await pass();

    assertEquals(sent(), ["accounts lin", "hashtags lin"]);
    assertEquals(calls.map(({ params }) => [params.get("limit"), params.has("resolve")]), [
        ["5", false],
        ["5", false],
    ]);
});

Deno.test("suggestions show what was found and put the people in the store", async () => {
    const { state, store, search } = setup();

    await search("  lino ");

    assertEquals(state.suggestions?.for, "lino");
    assertEquals(state.suggestions?.people.map(({ id }) => id), ["lino"]);
    assertEquals(state.suggestions?.tags.map(({ name }) => name), ["lino"]);
    assertEquals(store.account("lino")?.id, "lino");
    assertEquals(state.searching, false);
});

Deno.test("a slow answer to replaced text never shows", async () => {
    const { state, calls, pass } = setup();

    state.type("old");
    await pass();
    state.type("new");
    await pass();

    assertEquals(calls.map(({ signal }) => signal?.aborted), [true, true, false, false]);

    for (const call of calls.slice(2)) call.answer();
    await settle();
    for (const call of calls.slice(0, 2)) call.answer();
    await settle();

    assertEquals(state.suggestions?.for, "new");
    assertEquals(state.searching, false);
});

Deno.test("the last suggestions stay while the next load", async () => {
    const { state, search } = setup();
    await search("lin");

    state.type("lino");

    assertEquals([state.suggestions?.for, state.searching], ["lin", true]);

    state.type("lin ");

    assertEquals([state.suggestions?.for, state.searching], ["lin", false]);
});

Deno.test("suggestions go when the text is cleared or turns into something else", async () => {
    for (
        const [before, text] of [
            ["lino", " "],
            ["lino", "lino@tiny.garden"],
            ["lino@tiny.garden", "lino@tiny."],
            ["lino", "https://tiny.garden/about"],
            ["lino", "https://social.example/@lino"],
        ]
    ) {
        const { state, search } = setup();
        await search(before);

        state.type(text);

        assertEquals(state.suggestions, undefined, text);
    }
});

Deno.test("blank text, links and pages ask for nothing", async () => {
    const { state, calls, pass } = setup();

    for (const text of [" ", "https://tiny.garden/about", "https://social.example/@lino"]) {
        state.type(text);
        await pass();

        assertEquals(state.searching, false, text);
    }

    assertEquals(calls.length, 0);
});

Deno.test("an address asks only for people, whose suggestion stays while it is typed", async () => {
    const { state, search, sent } = setup();

    await search("@lino@tiny.garden");

    assertEquals(sent(), ["accounts lino@tiny.garden"]);
    assertEquals(state.suggestions?.tags, []);

    state.type("@lino@tiny.gardens");

    assertEquals(state.suggestions?.for, "lino@tiny.garden");
});

Deno.test("a visitor's short text asks only for tags, and longer text for people too", async () => {
    const { state, search, sent, calls } = setup({ signedIn: false });

    await search(" @lino ");

    assertEquals(sent(), ["hashtags @lino"]);
    assertEquals(state.suggestions?.people, []);

    await search("linos");
    await search("a@b.example");

    assertEquals(sent(1), ["accounts linos", "hashtags linos", "accounts a@b.example"]);
    assertEquals(
        calls.filter(({ params }) => params.has("offset") || params.has("resolve")),
        [],
    );
});

Deno.test("one failed call leaves the other's results showing", async () => {
    for (const failing of ["accounts", "hashtags"]) {
        const { state, calls, pass } = setup();
        state.type("lino");
        await pass();

        for (const call of calls) {
            if (call.kind === failing) call.fail();
            else call.answer();
        }
        await settle();

        assertEquals(state.failed, false);
        assertEquals(
            [state.suggestions?.people.length, state.suggestions?.tags.length],
            failing === "accounts" ? [0, 1] : [1, 0],
        );
    }
});

Deno.test("a search whose every call fails leaves none, until typing again", async () => {
    for (const text of ["lino", "lino@tiny.garden"]) {
        const { state, calls, pass, search } = setup();
        await search(text);

        state.type(`${text}a`);
        await pass();
        for (const call of calls) call.fail();
        await settle();

        assertEquals([state.failed, state.suggestions, state.searching], [true, undefined, false]);

        state.type(text);

        assertEquals(state.failed, false);
    }
});

Deno.test("closing drops the search and keeps the text and suggestions", async () => {
    const { state, calls, pass, search } = setup();
    await search("lin");
    state.type("lino");
    await pass();

    state.close();
    for (const call of calls) call.answer();
    await settle();

    assertEquals(calls.slice(2).map(({ signal }) => signal?.aborted), [true, true]);
    assertEquals([state.open, state.text, state.searching], [false, "lino", false]);
    assertEquals(state.suggestions?.for, "lin");
});

Deno.test("closing during the pause asks for nothing", async () => {
    const { state, calls, pass } = setup();

    state.type("lino");
    state.close();
    await pass();

    assertEquals(calls.length, 0);
});

Deno.test("clearing empties the text and the suggestions", async () => {
    const { state, search } = setup();
    await search("lino");

    state.clear();

    assertEquals(
        [state.open, state.text, state.suggestions, state.found],
        [false, "", undefined, undefined],
    );
});

Deno.test("a change of account empties the field, and the first account to arrive doesn't", () => {
    const { state } = setup();
    state.show("lino");

    state.useAccount(undefined);
    state.useAccount("1");
    state.useAccount("1");
    assertEquals(state.text, "lino");

    state.useAccount("2");
    assertEquals(state.text, "");

    state.show("lino");
    state.useAccount(undefined);
    assertEquals(state.text, "");
});

Deno.test("what shows the account's text runs again as it changes, with the field empty", async () => {
    const { state } = setup();
    state.useAccount("1");
    state.show("lino");
    const { seen, stop } = observe(() => state.accountId);
    await settle();

    state.useAccount("2");
    await settle();
    stop();

    assertEquals([seen, state.text], [["1", "2"], ""]);
});

Deno.test("the timeline to go back to is read again when it changes", async () => {
    const { state } = setup();
    const { seen, stop } = observe(() => state.timeline);
    await settle();

    state.timeline = "/explore/federated";
    await settle();
    stop();

    assertEquals(seen, ["/explore/local", "/explore/federated"]);
});
Deno.test("showing a text fills the field without opening or searching", async () => {
    const { state, calls, pass, search } = setup();
    await search("lin");

    state.show("lino");
    await pass();

    assertEquals(
        [state.open, state.text, state.suggestions, state.found?.q],
        [false, "lino", undefined, "lino"],
    );
    assertEquals(calls.length, 2);
});

Deno.test("the results of a query are kept while it, the client and the store are", () => {
    const { state, client, current } = setup();

    const first = state.resultsFor("lino");

    assertStrictEquals(state.resultsFor("lino"), first);
    assertNotStrictEquals(state.resultsFor("other"), first);

    const again = state.resultsFor("lino");

    assertNotStrictEquals(again, first);

    current.client = createClient("https://social.example");

    assertNotStrictEquals(state.resultsFor("lino"), again);

    current.client = undefined;

    assertEquals(state.resultsFor("lino"), undefined);

    current.client = client;

    assertEquals(state.resultsFor("  "), undefined);
});

Deno.test("results can be asked for in a derived value", () => {
    const { state } = setup();

    const first = derive(() => state.resultsFor("lino"));
    const other = derive(() => state.resultsFor("other"));

    assertStrictEquals(first?.found.q, "lino");
    assertStrictEquals(other?.found.q, "other");
});

Deno.test("kept results go on updating after the page that asked for them is gone", async () => {
    const { state, calls } = setup();
    let results: ReturnType<typeof state.resultsFor>;
    const leave = inRoot(() => {
        results = state.resultsFor("lino");
        assertEquals(results?.people.ids, []);
    });
    leave();

    const loading = state.resultsFor("lino")?.people.loadMore();
    await settle();
    calls[0].answer();
    await loading;

    assertEquals(results?.people.ids, ["lino"]);
});
