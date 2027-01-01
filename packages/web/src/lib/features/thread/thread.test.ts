import { assertEquals, assertRejects } from "@std/assert";
import { ApiError, type Client } from "../../api/mod.ts";
import { status } from "../../api/testing.ts";
import { Store } from "../../store/store.ts";
import {
    ANCESTORS_MAX,
    cachedThread,
    cacheThread,
    gapsAbove,
    loadThread,
    phaseMessage,
    phaseOf,
    replyPlaceholders,
    shownThread,
    type Thread,
    THREADS_KEPT,
    withReplies,
} from "./thread.ts";

const apiError = (code: number): ApiError => new ApiError(code, "error", undefined, undefined);

const clientOf = (
    get: () => Promise<ReturnType<typeof status>>,
    context: () => Promise<{
        ancestors: ReturnType<typeof status>[];
        descendants: ReturnType<typeof status>[];
    }>,
): Pick<
    Client,
    "statuses"
> => ({ statuses: { get, context } } as unknown as Pick<Client, "statuses">);

Deno.test("a thread keeps the server's order and puts every post in the store", async () => {
    const store = new Store();
    const client = clientOf(
        () => Promise.resolve(status({ id: "2" })),
        () =>
            Promise.resolve({
                ancestors: [status({ id: "1" })],
                descendants: [status({ id: "3" }), status({ id: "4" })],
            }),
    );

    const thread = await loadThread(client, store, "2");

    assertEquals(thread, { ancestors: ["1"], focal: "2", descendants: ["3", "4"] });
    assertEquals(store.status("4")?.id, "4");
});

Deno.test("both requests of a thread stop when the load is aborted", async () => {
    const { signal } = new AbortController();
    const signals: unknown[] = [];
    const client = {
        statuses: {
            get: (_id: string, options: unknown) => {
                signals.push(options);

                return Promise.resolve(status({ id: "2" }));
            },
            context: (_id: string, options: unknown) => {
                signals.push(options);

                return Promise.resolve({ ancestors: [], descendants: [] });
            },
        },
    } as unknown as Pick<Client, "statuses">;

    await loadThread(client, new Store(), "2", signal);

    assertEquals(signals, [{ signal }, { signal }]);
});

Deno.test("a status the viewer can't see gives no thread", async () => {
    const client = clientOf(
        () => Promise.reject(apiError(404)),
        () => Promise.reject(apiError(404)),
    );

    assertEquals(await loadThread(client, new Store(), "9"), undefined);
});

Deno.test("other failures are thrown", async () => {
    const client = clientOf(
        () => Promise.reject(apiError(500)),
        () => Promise.resolve({ ancestors: [], descendants: [] }),
    );

    await assertRejects(() => loadThread(client, new Store(), "9"), ApiError);
});

const loaded: Thread = { ancestors: ["1"], focal: "2", descendants: ["3"] };

Deno.test("a cached status is shown alone until its thread is loaded", () => {
    assertEquals(shownThread("2", undefined, true), { ancestors: [], focal: "2", descendants: [] });
    assertEquals(shownThread("2", loaded, true), loaded);
    assertEquals(shownThread("2", loaded, false), loaded);
    assertEquals(shownThread("2", undefined, false), undefined);
});

Deno.test("a thread loaded for another id is never shown under the new id", () => {
    assertEquals(shownThread("5", loaded, false), undefined);
    assertEquals(shownThread("5", loaded, true), { ancestors: [], focal: "5", descendants: [] });
});

Deno.test("a page waits for the post, or for the replies when the post is cached", () => {
    assertEquals(phaseOf("2", undefined, false, undefined), "post-loading");
    assertEquals(phaseOf("2", undefined, true, undefined), "replies-loading");
    assertEquals(phaseOf("5", loaded, true, undefined), "replies-loading");
});

Deno.test("a loaded page is ready, with or without ancestors and replies", () => {
    assertEquals(phaseOf("2", loaded, true, undefined), "ready");
    assertEquals(
        phaseOf("2", { ancestors: [], focal: "2", descendants: [] }, false, undefined),
        "ready",
    );
});

Deno.test("a status the server doesn't have is missing even when it is cached", () => {
    assertEquals(phaseOf("2", undefined, true, { key: "2", kind: "missing" }), "missing");
    assertEquals(phaseOf("2", undefined, false, { key: "2", kind: "missing" }), "missing");
    assertEquals(phaseOf("2", loaded, true, { key: "2", kind: "missing" }), "missing");
});

Deno.test("a failed first load keeps a cached post and reports the replies", () => {
    assertEquals(phaseOf("2", undefined, true, { key: "2", kind: "failed" }), "replies-failed");
    assertEquals(phaseOf("2", undefined, false, { key: "2", kind: "failed" }), "post-failed");
});

Deno.test("a page says what it waits for, and leaves a missing post and failures to their own message", () => {
    assertEquals(phaseMessage("post-loading"), "Loading post…");
    assertEquals(phaseMessage("replies-loading"), "Loading replies…");
    assertEquals(phaseMessage("missing"), undefined);
    assertEquals(phaseMessage("post-failed"), undefined);
    assertEquals(phaseMessage("replies-failed"), undefined);
    assertEquals(phaseMessage("ready"), undefined);
});

Deno.test("a problem found for the previous id doesn't follow the page to the next", () => {
    assertEquals(phaseOf("5", undefined, true, { key: "2", kind: "failed" }), "replies-loading");
    assertEquals(phaseOf("5", undefined, false, { key: "2", kind: "missing" }), "post-loading");
});

const threadOf = (focal: string): Thread => ({ ancestors: ["0"], focal, descendants: ["9"] });

Deno.test("a kept thread is found by its post, only with the store it was kept with", () => {
    const store = new Store();
    const thread = threadOf("2");

    cacheThread(store, thread);

    assertEquals(cachedThread(store, "2"), thread);
    assertEquals(cachedThread(store, "3"), undefined);
    assertEquals(cachedThread(new Store(), "2"), undefined);
});

Deno.test("keeping a thread again replaces it and makes it the newest", () => {
    const store = new Store();
    const newer = { ...threadOf("1"), descendants: ["8", "9"] };
    cacheThread(store, threadOf("1"));
    cacheThread(store, threadOf("2"));

    cacheThread(store, newer);
    for (let i = 3; i <= THREADS_KEPT + 1; i++) cacheThread(store, threadOf(`${i}`));

    assertEquals(cachedThread(store, "1"), newer);
    assertEquals(cachedThread(store, "2"), undefined);
});

Deno.test("a store keeps at most so many threads, dropping the oldest", () => {
    const store = new Store();

    for (let i = 0; i <= THREADS_KEPT; i++) cacheThread(store, threadOf(`${i}`));

    assertEquals(cachedThread(store, "0"), undefined);
    assertEquals(cachedThread(store, "1"), threadOf("1"));
    assertEquals(cachedThread(store, `${THREADS_KEPT}`), threadOf(`${THREADS_KEPT}`));
});

/** A post at minute `at`, replying to `parent`. */
const reply = (id: string, parent: string | null, at = 0) => ({
    id,
    in_reply_to_id: parent,
    created_at: new Date(at * 60_000).toISOString(),
});

const ids = (posts: readonly { id: string }[]): string[] => posts.map(({ id }) => id);

// "a" has the replies "b", with "c" under it, and "d".
const tree = [reply("a", null), reply("b", "a"), reply("c", "b"), reply("d", "a")];

Deno.test("an extra reply goes after everything under its parent", () => {
    const toFocal = withReplies(tree, [reply("x", "a")]);
    const nested = withReplies(tree, [reply("x", "b")]);
    const leaf = withReplies(tree, [reply("x", "c")]);

    assertEquals(ids(toFocal), ["a", "b", "c", "d", "x"]);
    assertEquals(ids(nested), ["a", "b", "c", "x", "d"]);
    assertEquals(ids(leaf), ["a", "b", "c", "x", "d"]);
});

Deno.test("extra replies to one post show oldest first, however they are given", () => {
    const added = withReplies(tree, [reply("new", "b", 2), reply("old", "b", 1)]);

    assertEquals(ids(added), ["a", "b", "c", "old", "new", "d"]);
});

Deno.test("an extra reply to another extra reply goes under it, even if it looks older", () => {
    const added = withReplies(tree, [reply("child", "parent", 1), reply("parent", "d", 2)]);

    assertEquals(ids(added), ["a", "b", "c", "d", "parent", "child"]);
});

Deno.test("an extra reply whose parent isn't there, or that is there already, is left out", () => {
    const added = withReplies(tree, [reply("x", "elsewhere"), reply("y", null), reply("c", "b")]);

    assertEquals(ids(added), ["a", "b", "c", "d"]);
    assertEquals(withReplies([], [reply("x", "a")]), []);
});

const post = (id: string, parent: string | null, parentAuthor = parent) => ({
    id,
    in_reply_to_id: parent,
    in_reply_to_account_id: parentAuthor,
});

Deno.test("a gap shows where a post of the thread is missing above another", () => {
    const whole = gapsAbove([post("a", null), post("b", "a"), post("c", "b")]);
    const hidden = gapsAbove([post("a", null), post("c", "b")]);
    const unseenRoot = gapsAbove([post("b", "a"), post("c", "b")]);
    const deleted = gapsAbove([post("c", null, "author")]);

    assertEquals(whole, [false, false, false]);
    assertEquals(hidden, [false, true]);
    assertEquals(unseenRoot, [true, false]);
    assertEquals(deleted, [true]);
});

Deno.test("no gap shows above a thread cut at the most posts the server sends", () => {
    const posts = Array.from({ length: ANCESTORS_MAX + 1 }, (_, i) => post(`${i + 1}`, `${i}`));

    assertEquals(gapsAbove(posts).includes(true), false);
    assertEquals(gapsAbove(posts.slice(1))[0], true);
});

Deno.test("a placeholder row stands for each reply on its way, up to three", () => {
    const rows = [-1, 0, 1, 3, 4, 200].map(replyPlaceholders);

    assertEquals(rows, [0, 0, 1, 3, 3, 3]);
});
