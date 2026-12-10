import { assertEquals, assertRejects } from "@std/assert";
import type { Cast, Member } from "./cast.ts";
import { remoteSeeds } from "./seeds-remote.ts";
import type { Stage } from "./stage.ts";

const seed = (id: string) => {
    const found = remoteSeeds.find((candidate) => candidate.id === id);
    if (found === undefined) throw new Error(`No seed ${id}`);

    return found;
};

type Call = { readonly by: string; readonly what: string; readonly with?: unknown };

/**
 * A stage that records what is done: the remote members' calls, with who made them, and the
 * viewer's. The viewer's follows are accepted after `waits` checks, and the remote search finds
 * `found`.
 */
const stageWith = (found: readonly unknown[], waits = 0) => {
    const calls: Call[] = [];
    let checks = 0;
    const record = (by: string, what: string, withWhat?: unknown) => {
        calls.push({ by, what, with: withWhat });
    };
    const memberOf = (username: string): Member =>
        ({
            username,
            client: {
                search: (
                    query: unknown,
                ) => (record(username, "search", query), Promise.resolve({ statuses: found })),
                accounts: {
                    lookup: () => Promise.resolve({ id: "v1", acct: "me@local.test" }),
                    follow: (id: string) => (record(username, "follow", id), Promise.resolve({})),
                },
                statuses: {
                    post: (
                        params: unknown,
                    ) => (record(username, "post", params), Promise.resolve({})),
                    favourite: () => (record(username, "favourite"), Promise.resolve({})),
                    reblog: () => (record(username, "reblog"), Promise.resolve({})),
                },
                media: {
                    upload: () => Promise.resolve({ id: "m1" }),
                    get: () => Promise.resolve({ id: "m1", url: "https://remote.test/m1" }),
                },
            },
        }) as unknown as Member;
    const names = {
        plain: "ada",
        emoji: "emi",
        rtl: "rtl",
        custom: "cus",
        long: "alex",
        nameless: "nom",
    };
    const stage = {
        me: { acct: "me" },
        client: {
            statuses: { post: () => Promise.resolve({ uri: "https://local.test/s/1" }) },
            accounts: {
                lookup: (acct: string) => Promise.resolve({ id: acct, acct }),
                follow: (id: string) => (record("viewer", "follow", id), Promise.resolve({})),
                relationships: () => {
                    record("viewer", "relationships");

                    return Promise.resolve([{ following: ++checks > waits }]);
                },
            },
        },
        remote: {
            member: (name: keyof typeof names) => Promise.resolve(memberOf(names[name])),
        } as unknown as Cast,
    } as unknown as Stage;

    return { stage, calls };
};

const by = (calls: readonly Call[], who: string, what: string) =>
    calls.filter((call) => call.by === who && call.what === what);

Deno.test("a reply answers the viewer's post as the second instance knows it, mentioning the viewer there", async () => {
    const { stage, calls } = stageWith([{ id: "remote-id" }]);

    await seed("remote-replies").run(stage);

    const posts = calls.filter((call) => call.what === "post").map((call) => call.with);
    assertEquals(posts, [
        {
            status: "@me@local.test Hello from afar.",
            in_reply_to_id: "remote-id",
            visibility: "public",
        },
        {
            status: "@me@local.test Answering from another instance.",
            in_reply_to_id: "remote-id",
            visibility: "public",
        },
    ]);
});

Deno.test("the second instance fetches the viewer's post when it searches for it", async () => {
    const { stage, calls } = stageWith([{ id: "remote-id" }]);

    await seed("remote-likes").run(stage);

    assertEquals(by(calls, "ada", "search")[0].with, {
        q: "https://local.test/s/1",
        type: "statuses",
        resolve: true,
    });
});

Deno.test("everyone likes the viewer's post, and all but the first boost it", async () => {
    const { stage, calls } = stageWith([{ id: "remote-id" }]);

    await seed("remote-likes").run(stage);

    assertEquals(calls.filter((call) => call.what === "favourite").map((call) => call.by), [
        "ada",
        "emi",
        "rtl",
    ]);
    assertEquals(calls.filter((call) => call.what === "reblog").map((call) => call.by), [
        "emi",
        "rtl",
    ]);
});

Deno.test("a seed says so when the second instance can't find the viewer's post", async () => {
    const { stage } = stageWith([]);

    await assertRejects(() => seed("remote-likes").run(stage), Error, "can't find");
});

Deno.test("every remote cast member is followed, and the follow is waited for", async () => {
    const { stage, calls } = stageWith([], 1);

    await seed("remote-profiles").run(stage);

    assertEquals(by(calls, "viewer", "follow").length, 6);
    assertEquals(by(calls, "viewer", "relationships").length, 7);
});

Deno.test("the remote cast follows the viewer, as the emoji and right-to-left members", async () => {
    const { stage, calls } = stageWith([]);

    await seed("remote-follows").run(stage);

    assertEquals(calls.filter((call) => call.what === "follow").map((call) => call.by), [
        "emi",
        "rtl",
    ]);
    assertEquals(by(calls, "emi", "follow")[0].with, "v1");
});

Deno.test("the remote posts have a warning, a picture and a poll, and are posted by the followed member", async () => {
    const { stage, calls } = stageWith([]);

    await seed("remote-posts").run(stage);

    const posts = by(calls, "ada", "post").map((call) => call.with as Record<string, unknown>);
    assertEquals(posts.length, 4);
    assertEquals(posts.filter((post) => post.spoiler_text === "Remote spoilers").length, 1);
    assertEquals(posts.filter((post) => post.media_ids !== undefined).length, 1);
    assertEquals(posts.filter((post) => post.poll !== undefined).length, 1);
    assertEquals(by(calls, "viewer", "follow").length, 1);
});
