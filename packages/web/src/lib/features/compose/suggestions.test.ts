import { assertEquals, assertRejects } from "@std/assert";
import type { Account, CustomEmoji } from "../../api/mod.ts";
import { account } from "../../../../../client-api/testing.ts";
import { type EmojiSuggestion, Suggestions, type SuggestionsApi } from "./suggestions.ts";

const customEmoji = (shortcode: string, fields: Partial<CustomEmoji> = {}): CustomEmoji => ({
    shortcode,
    url: `https://social.example/emojis/${shortcode}.png`,
    static_url: `https://social.example/emojis/${shortcode}.png`,
    visible_in_picker: true,
    category: null,
    ...fields,
});

const unicode = {
    "1F44D": ["+1", "thumbsup"],
    "2600": "sunny",
    "1F60A": "blush",
    "1F604": ["smile", "smiley_face"],
    "1F63A": "smiley_cat",
    "1F3F3-FE0F-200D-1F308": "rainbow_flag",
    "1F441-200D-1F5E8": "eye_speech_bubble",
    "1F308": "rainbow",
};

const person = (id: string, acct: string, display_name: string): Account => ({
    ...account,
    id,
    acct,
    username: acct.split("@")[0],
    display_name,
});

/**
 * Suggestions over a fake API that records its calls and answers with `emojis` in turn. `hook`
 * runs at each pause, `onRequest` at each search, and `followed` is who the account follows, or
 * why it can't be known. `following` has the calls for that, apart from the others.
 */
const setup = (
    emojis: (CustomEmoji[] | Error)[] = [[]],
    hook: () => void = () => {},
    onRequest: () => void = () => {},
    followed: Account[] | Error = [],
    results?: Account[] | Error,
) => {
    const calls: unknown[][] = [];
    const following: unknown[][] = [];
    const accounts: Account[] = [{ ...account, id: "9", acct: "alice@remote.example" }, account];
    const api: SuggestionsApi = {
        accounts: {
            search: (query, options) => {
                calls.push(["accounts.search", query, options?.signal]);
                onRequest();

                const answer = results ?? accounts;

                return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
            },
            following: (id, query) => {
                following.push([id, query]);

                return followed instanceof Error
                    ? Promise.reject(followed)
                    : Promise.resolve({ items: followed });
            },
        },
        search: (query, options) => {
            calls.push(["search", query, options?.signal]);
            onRequest();

            return Promise.resolve({
                accounts: [],
                statuses: [],
                hashtags: [{
                    id: "1",
                    name: "cats",
                    url: "https://social.example/tags/cats",
                    history: [],
                }],
            });
        },
        emojis: {
            list: () => {
                calls.push(["emojis.list"]);
                const next = (emojis.length > 1 ? emojis.shift() : undefined) ?? emojis[0];

                return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
            },
        },
    };
    const sleeps: number[] = [];
    const recent: EmojiSuggestion[] = [];
    let loads = 0;
    const suggestions = new Suggestions(api, "1", {
        recent: () => recent,
        sleep: (ms) => {
            sleeps.push(ms);
            hook();

            return Promise.resolve();
        },
        loadUnicode: () => {
            loads++;

            return Promise.resolve(unicode);
        },
    });

    return { suggestions, calls, following, sleeps, recent, loads: () => loads };
};

const texts = async (
    suggestions: Suggestions,
    query: string,
): Promise<string[]> =>
    (await suggestions.find({ kind: "emoji", query })).map((suggestion) => suggestion.text);

Deno.test("a mention searches accounts after a pause and offers their addresses", async () => {
    const { suggestions, calls, sleeps } = setup();
    const signal = new AbortController().signal;
    const found = await suggestions.find({ kind: "mention", query: "ali" }, signal);

    assertEquals(sleeps, [150]);
    assertEquals(calls, [["accounts.search", { q: "ali", limit: 5, resolve: false }, signal]]);
    assertEquals(found.map((suggestion) => suggestion.text), ["@alice@remote.example", "@alice"]);
    assertEquals(found[0].kind, "account");
});

Deno.test("a mention with a domain asks the server to resolve it", async () => {
    const { suggestions, calls } = setup();

    await suggestions.find({ kind: "mention", query: "alice@remote.example" });

    assertEquals(calls[0][1], { q: "alice@remote.example", limit: 5, resolve: true });
});

Deno.test("a hashtag searches hashtags after a pause and offers their names", async () => {
    const { suggestions, calls, sleeps } = setup();

    assertEquals(await suggestions.find({ kind: "hashtag", query: "ca" }), [
        { kind: "hashtag", name: "cats", text: "#cats" },
    ]);
    assertEquals(sleeps, [150]);
    assertEquals(calls, [["search", { q: "ca", type: "hashtags", limit: 5 }, undefined]]);
});

Deno.test("a search aborted during the pause makes no request", async () => {
    const controller = new AbortController();
    const { suggestions, calls } = setup([[]], () => controller.abort());

    await assertRejects(() =>
        suggestions.find({ kind: "mention", query: "al" }, controller.signal)
    );
    await assertRejects(() =>
        suggestions.find({ kind: "hashtag", query: "al" }, controller.signal)
    );
    assertEquals(calls, []);
});

Deno.test("a search aborted while its request runs throws instead of answering", async () => {
    let controller = new AbortController();
    const { calls, suggestions } = setup([[]], () => {}, () => controller.abort());

    for (const kind of ["mention", "hashtag"] as const) {
        controller = new AbortController();
        await assertRejects(() => suggestions.find({ kind, query: "al" }, controller.signal));
    }
    assertEquals(calls.length, 2);
});

Deno.test("a failed request throws", async () => {
    const down = () => Promise.reject(new Error("down"));
    const failing = new Suggestions(
        {
            accounts: { search: down, following: down },
            search: down,
            emojis: { list: down },
        },
        "1",
        { sleep: () => Promise.resolve(), loadUnicode: () => Promise.resolve(unicode) },
    );

    await assertRejects(() => failing.find({ kind: "mention", query: "a" }), Error, "down");
    await assertRejects(() => failing.find({ kind: "hashtag", query: "a" }), Error, "down");
    await assertRejects(() => failing.find({ kind: "emoji", query: "sun" }), Error, "down");
});

Deno.test("emoji are found without a pause and custom ones come as shortcodes", async () => {
    const { suggestions, sleeps } = setup([[customEmoji("blobcat")]]);
    const found = await suggestions.find({ kind: "emoji", query: "blob" });

    assertEquals(sleeps, []);
    assertEquals(found, [{
        kind: "emoji",
        shortcode: "blobcat",
        text: ":blobcat:",
        url: "https://social.example/emojis/blobcat.png",
    }]);
});

Deno.test("the emoji are loaded once, and again after a load fails", async () => {
    const { suggestions, calls, loads } = setup([new Error("down"), [customEmoji("blobcat")]]);

    await assertRejects(() => texts(suggestions, "blob"), Error, "down");
    assertEquals(await texts(suggestions, "blob"), [":blobcat:"]);
    assertEquals(await texts(suggestions, "cat"), ["😺", ":blobcat:"]);
    assertEquals(calls.filter(([name]) => name === "emojis.list").length, 2);
    assertEquals(loads(), 1);
});

Deno.test("a custom emoji the picker hides isn't suggested", async () => {
    const { suggestions } = setup([[customEmoji("hidden", { visible_in_picker: false })]]);

    assertEquals(await texts(suggestions, "hid"), []);
});

Deno.test("emoji are ranked by prefix, word start, then substring, custom first on a tie", async () => {
    const { suggestions } = setup([[customEmoji("smile"), customEmoji("my_smile")]]);

    assertEquals(await texts(suggestions, "smile"), [
        ":smile:",
        "😄",
        "😺",
        ":my_smile:",
    ]);
    assertEquals(await texts(suggestions, "mile"), [":smile:", ":my_smile:", "😄", "😺"]);
    assertEquals(await texts(suggestions, "SMILE"), await texts(suggestions, "smile"));
});

Deno.test("at most eight emoji are suggested, the shortest first", async () => {
    const names = [
        "ab",
        "abc",
        "abcd",
        "abcde",
        "abcdef",
        "abcdefg",
        "abcdefgh",
        "abcdefghi",
        "abcdefghij",
    ];
    const { suggestions } = setup([names.toReversed().map((name) => customEmoji(name))]);

    assertEquals(await texts(suggestions, "ab"), names.slice(0, 8).map((name) => `:${name}:`));
});

Deno.test("a Unicode emoji is suggested once, by its best shortcode", async () => {
    const { suggestions } = setup();
    const found = await suggestions.find({ kind: "emoji", query: "thumbsup" });

    assertEquals(found, [{ kind: "emoji", shortcode: "thumbsup", text: "👍", unicode: "👍" }]);
    assertEquals(await texts(suggestions, "+1"), ["👍"]);
    assertEquals((await texts(suggestions, "mile")).filter((text) => text === "😄"), ["😄"]);
});

Deno.test("a text-style Unicode emoji gets the variation selector", async () => {
    const { suggestions } = setup();

    assertEquals(await texts(suggestions, "sunny"), ["☀️"]);
    assertEquals(await texts(suggestions, "rainbow_f"), ["\u{1F3F3}️‍\u{1F308}"]);
    assertEquals(await texts(suggestions, "rainbow"), ["🌈", "\u{1F3F3}️‍\u{1F308}"]);
    assertEquals(await texts(suggestions, "eye_s"), ["\u{1F441}‍\u{1F5E8}"]);
});

Deno.test("a failed Unicode load is tried again", async () => {
    let loads = 0;
    const api = { emojis: { list: () => Promise.resolve([]) } } as unknown as SuggestionsApi;
    const suggestions = new Suggestions(api, "1", {
        loadUnicode: () =>
            ++loads === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(unicode),
    });

    await assertRejects(() => texts(suggestions, "sunny"), Error, "offline");
    assertEquals(await texts(suggestions, "sunny"), ["☀️"]);
    assertEquals(loads, 2);
});

Deno.test("an emoji search aborted while loading throws", async () => {
    const { suggestions } = setup();
    const controller = new AbortController();
    const found = suggestions.find({ kind: "emoji", query: "su" }, controller.signal);

    controller.abort();

    await assertRejects(() => found);
});

Deno.test("the real shortcodes find an emoji", async () => {
    const unused = () => Promise.reject(new Error("unused"));
    const suggestions = new Suggestions({
        accounts: { search: unused, following: unused },
        search: unused,
        emojis: { list: () => Promise.resolve([]) },
    }, "1");

    assertEquals((await suggestions.find({ kind: "emoji", query: "thumbsu" }))[0].text, "👍");
});

Deno.test("a bare @ suggests the followed accounts, without a pause or a search", async () => {
    const followed = Array.from(
        { length: 10 },
        (_, i) => person(`${i + 2}`, `user${i}`, `User ${i}`),
    );
    const { suggestions, calls, following, sleeps } = setup([[]], () => {}, () => {}, followed);
    const found = await suggestions.find({ kind: "mention", query: "" });

    assertEquals(
        found.map((suggestion) => suggestion.text),
        followed.slice(0, 8).map((a) => `@${a.acct}`),
    );
    assertEquals(sleeps, []);
    assertEquals(calls, []);
    assertEquals(following, [["1", { limit: 40 }]]);
});

Deno.test("the followed accounts are fetched once, and again after a fetch fails", async () => {
    const { suggestions, following } = setup([[]], () => {}, () => {}, new Error("down"));

    await assertRejects(() => suggestions.find({ kind: "mention", query: "" }), Error, "down");
    await assertRejects(() => suggestions.find({ kind: "mention", query: "" }), Error, "down");
    assertEquals(following.length, 2);

    const kept = setup([[]], () => {}, () => {}, [person("2", "bob", "Bob")]);

    await kept.suggestions.find({ kind: "mention", query: "" });
    await kept.suggestions.find({ kind: "mention", query: "b" });
    assertEquals(kept.following.length, 1);
});

Deno.test("a short mention lists the followed accounts that fit, then the server's others", async () => {
    const followed = [
        person("2", "bob@remote.example", "Bobby"),
        person("3", "carol", "Alicia"),
        person("4", "dave", "Dave"),
    ];
    const { suggestions, sleeps } = setup([[]], () => {}, () => {}, followed);
    const found = await suggestions.find({ kind: "mention", query: "AL" });

    assertEquals(sleeps, [150]);
    assertEquals(found.map((suggestion) => suggestion.text), [
        "@carol",
        "@alice@remote.example",
        "@alice",
    ]);
    assertEquals(
        (await suggestions.find({ kind: "mention", query: "bo" }))[0].text,
        "@bob@remote.example",
    );
});

Deno.test("a server result that is also followed comes once, in the followed place", async () => {
    const alice = person("1", "alice", "Alice");
    const { suggestions } = setup([[]], () => {}, () => {}, [alice]);
    const found = await suggestions.find({ kind: "mention", query: "ali" });

    assertEquals(found.map((suggestion) => suggestion.text), ["@alice", "@alice@remote.example"]);
});

Deno.test("a mention gets at most eight accounts", async () => {
    const followed = Array.from({ length: 6 }, (_, i) => person(`${i + 2}`, `ab${i}`, `X${i}`));
    const results = Array.from({ length: 5 }, (_, i) => person(`${i + 20}`, `ab_s${i}`, `Y${i}`));
    const { suggestions } = setup([[]], () => {}, () => {}, followed, results);

    assertEquals((await suggestions.find({ kind: "mention", query: "ab" })).length, 8);
});

Deno.test("a mention of four characters or more is the server's alone", async () => {
    const { suggestions, following } = setup([[]], () => {}, () => {}, [
        person("2", "alicia", "A"),
    ]);
    const found = await suggestions.find({ kind: "mention", query: "alic" });

    assertEquals(found.map((suggestion) => suggestion.text), ["@alice@remote.example", "@alice"]);
    assertEquals(following, []);
});

Deno.test("if the server search fails, a short mention gets the followed accounts that fit", async () => {
    const down = new Error("down");
    const { suggestions } = setup([[]], () => {}, () => {}, [person("2", "bob", "Bob")], down);

    assertEquals((await suggestions.find({ kind: "mention", query: "bo" })).map((s) => s.text), [
        "@bob",
    ]);
    await assertRejects(() => suggestions.find({ kind: "mention", query: "zz" }), Error, "down");
    await assertRejects(() => suggestions.find({ kind: "mention", query: "bobby" }), Error, "down");
});

Deno.test("if the followed accounts can't be fetched, a short mention is the server's alone", async () => {
    const { suggestions } = setup([[]], () => {}, () => {}, new Error("down"));
    const found = await suggestions.find({ kind: "mention", query: "al" });

    assertEquals(found.map((suggestion) => suggestion.text), ["@alice@remote.example", "@alice"]);
});

Deno.test("an aborted search throws even when followed accounts fit", async () => {
    const controller = new AbortController();
    const { suggestions } = setup(
        [[]],
        () => {},
        () => controller.abort(),
        [person("2", "bob", "Bob")],
        new Error("down"),
    );

    await assertRejects(() =>
        suggestions.find({ kind: "mention", query: "bo" }, controller.signal)
    );
});

Deno.test("a bare colon suggests the recent emoji, without loading any", async () => {
    const { suggestions, calls, recent, loads } = setup();

    assertEquals(await suggestions.find({ kind: "emoji", query: "" }), []);
    recent.push({ kind: "emoji", shortcode: "sunny", text: "☀️", unicode: "☀️" });

    assertEquals(await suggestions.find({ kind: "emoji", query: "" }), recent);
    assertEquals(calls, []);
    assertEquals(loads(), 0);
});

Deno.test("a bare colon suggests only the eight latest recent emoji", async () => {
    const { suggestions, recent } = setup();
    for (let index = 0; index < 10; index++) {
        recent.push({ kind: "emoji", shortcode: `e${index}`, text: `:e${index}:` });
    }

    const found = await suggestions.find({ kind: "emoji", query: "" });

    assertEquals(found, recent.slice(0, 8));
});

Deno.test("an emoji of one character is ranked like any other", async () => {
    const { suggestions } = setup([[customEmoji("blobcat")]]);

    assertEquals((await texts(suggestions, "b")).slice(0, 3), [":blobcat:", "😊", "👁‍🗨"]);
});
