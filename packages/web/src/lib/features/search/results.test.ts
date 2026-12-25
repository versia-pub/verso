import { assertEquals, assertNotStrictEquals } from "@std/assert";
import { createClient } from "../../api/mod.ts";
import { status, tag } from "../../api/testing.ts";
import { account } from "../../../../../client-api/testing.ts";
import { Store } from "../../store/store.ts";
import { importRunes } from "../../testing/runes.ts";
import type { SearchText } from "./query.ts";

const { SearchResults } = await importRunes<typeof import("./results.svelte.ts")>(
    import.meta.resolve("./results.svelte.ts"),
);
const { StoreState } = await importRunes<typeof import("../../store/state.svelte.ts")>(
    import.meta.resolve("../../store/state.svelte.ts"),
);

type Kind = "accounts" | "hashtags" | "statuses" | "link" | "relationships";

/** What the server answers for a kind: a body, or an error status. */
type Answer = (params: URLSearchParams) => unknown[] | number;

const accounts = (count: number, from = 0): unknown[] =>
    Array.from({ length: count }, (_, i) => ({ ...account, id: `${from + i}` }));

const tags = (count: number, from = 0): unknown[] =>
    Array.from({ length: count }, (_, i) => tag({ id: `${from + i}`, name: `tag${from + i}` }));

const setup = (
    {
        answers = {},
        signedIn = true,
        found = { kind: "text", q: "lino" },
        store = new StoreState(new Store()),
    }: {
        answers?: Partial<Record<Kind, Answer>>;
        signedIn?: boolean;
        found?: SearchText;
        store?: InstanceType<typeof StoreState>;
    } = {},
) => {
    const asked: { readonly kind: Kind; readonly params: URLSearchParams }[] = [];
    const client = createClient("https://social.example", {
        fetch: (input) => {
            const url = new URL(input instanceof Request ? input.url : input);
            const params = url.searchParams;
            const type = params.get("type");
            const kind: Kind = url.pathname.endsWith("/relationships")
                ? "relationships"
                : type === "accounts" || type === "hashtags" || type === "statuses"
                ? type
                : "link";
            asked.push({ kind, params });

            const answer = answers[kind]?.(params) ?? [];
            if (typeof answer === "number") {
                return Promise.resolve(
                    Response.json({ error: "Invalid date" }, { status: answer }),
                );
            }

            const empty = { accounts: [], statuses: [], hashtags: [] };
            const body = kind === "relationships"
                ? answer
                : kind === "link"
                ? { ...empty, ...answer[0] as object }
                : { ...empty, [kind]: answer };

            return Promise.resolve(Response.json(body));
        },
    });
    const results = new SearchResults({ client, store, signedIn, found });
    const paramsOf = (kind: Kind): URLSearchParams[] =>
        asked.filter((call) => call.kind === kind).map((call) => call.params);

    return { results, store, asked, paramsOf };
};

const windowOf = (params: URLSearchParams): (string | null)[] => [
    params.get("limit"),
    params.get("offset"),
];

Deno.test("a signed-in viewer's people and tags page by offset until a page isn't full", async () => {
    const { results, store, paramsOf } = setup({
        answers: {
            accounts: (params) => accounts(params.get("offset") === "0" ? 20 : 3, 100),
            hashtags: (params) =>
                tags(params.get("offset") === "0" ? 20 : 0, Number(params.get("offset"))),
        },
    });

    await results.load();

    assertEquals(results.people.done, false);
    assertEquals(results.tags.done, false);
    assertEquals(store.account("100")?.id, "100");

    await results.people.loadMore();
    await results.tags.loadMore();

    assertEquals(results.people.done, true);
    assertEquals(results.tags.done, true);
    assertEquals(results.tags.items.length, 20);
    assertEquals(paramsOf("accounts").map(windowOf), [["20", "0"], ["20", "20"]]);
    assertEquals(paramsOf("hashtags").map(windowOf), [["20", "0"], ["20", "20"]]);
});

Deno.test("there is no page past offset 10,000", async () => {
    const { results, paramsOf } = setup({
        answers: {
            hashtags: (params) => tags(20, Number(params.get("offset"))),
        },
    });

    while (!results.tags.done) await results.tags.loadMore();

    assertEquals(paramsOf("hashtags").length, 501);
    assertEquals(paramsOf("hashtags").at(-1)?.get("offset"), "10000");
});

Deno.test("a visitor gets one page of 40 people and tags, and no posts", async () => {
    const { results, asked } = setup({
        signedIn: false,
        found: { kind: "address", q: "lino@tiny.garden", host: "tiny.garden" },
        answers: { accounts: () => accounts(40), hashtags: () => tags(40) },
    });

    await results.load();
    await results.openPosts();

    assertEquals(results.posts, undefined);
    assertEquals(results.people.done, true);
    assertEquals(results.tags.done, true);
    assertEquals(results.people.relationships, undefined);
    assertEquals(asked.map(({ kind }) => kind).sort(), ["accounts", "hashtags"]);
    assertEquals(asked.map(({ params }) => windowOf(params)), [["40", null], ["40", null]]);
    assertEquals(asked.filter(({ params }) => params.has("resolve")), []);
});

Deno.test("a visitor's search for a link finds nothing by it", async () => {
    const { results, asked } = setup({
        signedIn: false,
        found: { kind: "link", q: "https://tiny.garden/x", host: "tiny.garden" },
    });

    await results.load();

    assertEquals(results.link, undefined);
    assertEquals(asked.filter(({ params }) => params.has("resolve")), []);
});

Deno.test("only a signed-in viewer's address is resolved", async () => {
    const address = setup({
        found: { kind: "address", q: "lino@tiny.garden", host: "tiny.garden" },
        answers: { accounts: () => accounts(1) },
    });
    const text = setup();

    await address.results.load();
    await text.results.load();

    assertEquals(address.paramsOf("accounts")[0].get("resolve"), "true");
    assertEquals(address.paramsOf("hashtags")[0].has("resolve"), false);
    assertEquals(text.paramsOf("accounts")[0].has("resolve"), false);
    assertEquals(address.paramsOf("relationships").length, 1);
});

Deno.test("loading again asks for nothing", async () => {
    const { results, asked } = setup();

    await results.load();
    await results.load();

    assertEquals(asked.map(({ kind }) => kind).sort(), ["accounts", "hashtags", "statuses"]);
});

Deno.test("loading everything leaves alone what a tab has loaded", async () => {
    const { results, asked } = setup({ answers: { accounts: () => accounts(20) } });
    await results.people.loadMore();

    await results.load();

    assertEquals(
        asked.map(({ kind }) => kind).filter((kind) => kind !== "relationships").sort(),
        ["accounts", "hashtags", "statuses"],
    );
});

Deno.test("a refused search of posts keeps the server's message and shows no error", async () => {
    let answer: number | unknown[] = 422;
    const { results } = setup({ answers: { statuses: () => answer } });

    await results.load();

    assertEquals(results.refused, "Invalid date");
    assertEquals(results.posts?.error, undefined);
    assertEquals(results.posts?.ids, []);

    answer = [status()];
    await results.openPosts();

    assertEquals(results.refused, undefined);
    assertEquals(results.posts?.ids, ["10"]);
});

Deno.test("a later search for the same query still hears a refusal of its feed", async () => {
    const answers = { statuses: (): number | unknown[] => 422 };
    const first = setup({ answers });
    await first.results.load();

    const second = setup({ answers, store: first.store });

    assertNotStrictEquals(second.results, first.results);
    assertEquals(second.results.refused, "Invalid date");

    answers.statuses = () => [status()];
    await second.results.openPosts();

    assertEquals(second.results.refused, undefined);

    answers.statuses = () => 422;
    await second.results.posts?.loadNewest();

    assertEquals(second.results.refused, "Invalid date");
});

Deno.test("any other failure of the posts shows in their feed", async () => {
    const { results } = setup({ answers: { statuses: () => 500 } });

    await results.load();

    assertEquals(results.refused, undefined);
    assertEquals(results.posts?.error, "500: Invalid date");
});

Deno.test("older posts are asked for by the last id, with the same query", async () => {
    const { results, paramsOf } = setup({
        answers: { statuses: (params) => params.has("max_id") ? [] : [status()] },
    });

    await results.load();
    await results.posts?.loadOlder();

    const older = paramsOf("statuses")[1];
    assertEquals([older.get("q"), older.get("max_id")], ["lino", "10"]);
});

Deno.test("opening the posts again leaves no gap when more than a page came since", async () => {
    let newest = 40;
    const { results } = setup({
        answers: {
            // As the server does: the newest page of what the bounds leave.
            statuses: (params) => {
                const before = Number(params.get("max_id") ?? newest + 1);
                const after = Number(params.get("min_id") ?? 10);

                return Array.from({ length: newest }, (_, i) => newest - i)
                    .filter((id) => id < before && id > after)
                    .slice(0, 20)
                    .map((id) => status({ id: `${id}` }));
            },
        },
    });
    await results.load();

    newest = 65;
    await results.openPosts();
    while (results.posts?.done === false) await results.posts.loadOlder();

    const shown = [...results.posts?.incoming ?? [], ...results.posts?.ids ?? []];
    assertEquals(shown, Array.from({ length: 55 }, (_, i) => `${65 - i}`));
});

Deno.test("posts that came after nothing was found show when they are opened again", async () => {
    let found: unknown[] = [];
    const { results } = setup({ answers: { statuses: () => found } });
    await results.load();

    found = [status()];
    await results.openPosts();

    assertEquals([results.empty, results.posts?.ids], [false, ["10"]]);
});

Deno.test("opening the posts while they load asks for them once", async () => {
    const { results, paramsOf } = setup();

    await Promise.all([results.openPosts(), results.openPosts()]);

    assertEquals(paramsOf("statuses").length, 1);
});

Deno.test("posts that can't be loaded again leave what was found as it was", async () => {
    for (const posts of [[], [status()]]) {
        let answer: unknown[] | number = posts;
        const { results } = setup({ answers: { statuses: () => answer } });
        await results.load();
        const { empty } = results;

        answer = 500;
        await results.openPosts();

        assertEquals([results.empty, results.failed], [empty, false]);
        assertEquals(results.posts?.ids, posts.map(({ id }) => id));
        if (posts.length > 0) assertEquals(results.posts?.error, undefined);
    }
});

Deno.test("results are empty once all three kinds have nothing", async () => {
    const { results } = setup();

    assertEquals([results.empty, results.failed, results.ready], [false, false, false]);

    await results.people.loadMore();

    assertEquals([results.empty, results.ready], [false, false]);

    await results.tags.loadMore();

    assertEquals([results.empty, results.ready], [false, true]);

    await results.openPosts();

    assertEquals([results.empty, results.failed], [true, false]);
});

Deno.test("results with something of one kind aren't empty", async () => {
    for (
        const answers of [
            { accounts: () => accounts(1) },
            { hashtags: () => tags(1) },
            { statuses: () => [status()] },
        ]
    ) {
        const { results } = setup({ answers });

        await results.load();

        assertEquals([results.empty, results.failed], [false, false]);
    }
});

Deno.test("results have failed only when every kind has", async () => {
    const fail = () => 500;
    const all = setup({ answers: { accounts: fail, hashtags: fail, statuses: fail } });
    const some = setup({ answers: { accounts: fail, hashtags: fail } });

    await all.results.load();
    await some.results.load();

    assertEquals([all.results.failed, all.results.empty, all.results.ready], [true, false, true]);
    assertEquals([some.results.failed, some.results.empty], [false, false]);
});

Deno.test("once every kind has settled, a screen reader is told which were found", async () => {
    const cases: [Partial<Record<Kind, Answer>>, string][] = [
        [{}, "Nothing found"],
        [{ hashtags: () => tags(1) }, "Found tags"],
        [
            { accounts: () => accounts(1), hashtags: () => tags(1), statuses: () => [status()] },
            "Found people, tags and posts",
        ],
        [{ statuses: () => 422 }, "Invalid date"],
        [{ accounts: () => accounts(1), statuses: () => 422 }, "Found people"],
        [{ accounts: () => 500 }, "Couldn't search"],
    ];

    for (const [answers, text] of cases) {
        const { results } = setup({ answers });
        assertEquals(results.settled, false);

        await results.load();

        assertEquals([results.settled, results.outcomeText], [true, text]);
    }
});

Deno.test("a visitor's results don't count posts", async () => {
    const empty = setup({ signedIn: false });
    const failed = setup({
        signedIn: false,
        answers: { accounts: () => 500, hashtags: () => 500 },
    });

    await empty.results.load();
    await failed.results.load();

    assertEquals([empty.results.empty, empty.results.ready], [true, true]);
    assertEquals(failed.results.failed, true);
});

Deno.test("a link to a post is followed once to the post's page", async () => {
    const found = status({ account: { ...account, acct: "lino@tiny.garden" } });
    const { results, store, paramsOf } = setup({
        found: { kind: "link", q: "https://tiny.garden/x", host: "tiny.garden" },
        answers: { link: () => [{ statuses: [found] }] },
    });

    await results.load();
    await results.load();

    assertEquals(results.linkPath, "/@lino@tiny.garden/10");
    assertEquals(store.status("10")?.id, "10");
    assertEquals(paramsOf("link").map((params) => [...params.keys()].sort()), [["q", "resolve"]]);
});

Deno.test("a link to an account leads to its page, and one that names nothing nowhere", async () => {
    const link: SearchText = { kind: "link", q: "https://tiny.garden/x", host: "tiny.garden" };
    const named = setup({ found: link, answers: { link: () => [{ accounts: [account] }] } });
    const nothing = setup({ found: link });

    await named.results.load();
    await nothing.results.load();

    assertEquals(named.results.linkPath, "/@alice");
    assertEquals(named.store.account("1")?.id, "1");
    assertEquals(nothing.results.linkPath, undefined);
    assertEquals(nothing.results.link?.status, "ready");
});
