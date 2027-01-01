import { assertEquals, assertStrictEquals } from "@std/assert";
import { status } from "../api/testing.ts";
import { settle } from "../live/testing.ts";
import { importRunes } from "../testing/runes.ts";
import { apiError, by, post, setup, tries } from "./testing.ts";

const { failureReason } = await importRunes<typeof import("./outbox.svelte.ts")>(
    import.meta.resolve("./outbox.svelte.ts"),
);
const { observe } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

const retryToast = "Couldn’t post.";

Deno.test("a sent post is a row that is posting, the newest first", async () => {
    using s = await setup();
    const first = tries();
    const second = tries();

    s.outbox.send(post("a"), first.run);
    s.outbox.send(post("b"), second.run);

    assertEquals(s.rows(), ["b:posting", "a:posting"]);
    assertEquals([first.count(), second.count()], [1, 1]);
    assertEquals([s.outbox.holds("a"), s.outbox.holds("c"), s.outbox.posted], [true, false, 0]);
});

Deno.test("a post that is taken gives way to the real one in one step, and is announced", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a"), a.run);
    const watched = observe(() => [s.outbox.of("1").length, s.posted.length, s.outbox.posted]);
    await settle();

    await a.succeed(by("1", { id: "11" }));

    assertEquals(watched.seen, [[1, 0, 0], [0, 1, 1]]);
    assertEquals(s.posted, [["11", "1"]]);
    assertEquals([s.announced, s.messages(), s.outbox.holds("a")], [
        ["Posting…", "Posted."],
        [],
        false,
    ]);
    watched.stop();
});

Deno.test("two posts that finish out of order each remove their own row", async () => {
    using s = await setup();
    const first = tries();
    const second = tries();
    s.outbox.send(post("a"), first.run);
    s.outbox.send(post("b"), second.run);

    await second.succeed(by("1", { id: "12" }));
    const between = s.rows();
    await first.succeed(by("1", { id: "11" }));

    assertEquals(between, ["a:posting"]);
    assertEquals(s.rows(), []);
    assertEquals(s.posted.map(([id]) => id), ["12", "11"]);
    assertEquals(s.outbox.posted, 2);
});

Deno.test("a post that fails stays with its reason, and an error says where to try again", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a"), a.run);

    await a.fail(apiError("Too long."));

    assertEquals(s.rows(), ["a:failed"]);
    assertEquals(s.outbox.of("1")[0]?.reason, "Too long.");
    assertEquals([s.messages(), s.kinds()], [[retryToast], ["error"]]);
    assertEquals(s.outbox.posted, 0);
});

Deno.test("a post can fail after another was taken", async () => {
    using s = await setup();
    const first = tries();
    const second = tries();
    s.outbox.send(post("a"), first.run);
    s.outbox.send(post("b"), second.run);

    await first.succeed();
    await second.fail();

    assertEquals(s.rows(), ["b:failed"]);
    assertEquals(s.outbox.posted, 1);
});

Deno.test("a retry posts again with no reason and no error toast", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a"), a.run);
    await a.fail();

    s.outbox.retry("a");

    assertEquals(s.rows(), ["a:posting"]);
    assertEquals(s.outbox.of("1")[0]?.reason, undefined);
    assertEquals([s.messages(), a.count()], [[], 2]);
    assertEquals(s.announced, ["Posting…", "Posting…"]);
});

Deno.test("the toast's Retry sends every failed post that shares it, and no other", async () => {
    using s = await setup();
    const first = tries();
    const second = tries();
    const other = tries();
    s.outbox.send(post("a"), first.run);
    s.outbox.send(post("b"), second.run);
    s.outbox.send(post("c", { accountId: "2", saved: false }), other.run);
    await first.fail();
    await second.fail();
    await other.fail();

    await s.press();

    assertEquals([s.rows(), s.rows("2")], [["b:posting", "a:posting"], ["c:failed"]]);
    assertEquals([first.count(), second.count(), other.count()], [2, 2, 1]);
    assertEquals(s.messages(), ["Couldn’t post as @bob. Nope."]);
});

Deno.test("retry, dismiss and edit do nothing to a post that is posting or unknown", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a"), a.run);

    for (const id of ["a", "nope"]) {
        s.outbox.retry(id);
        s.outbox.dismiss(id);
        s.outbox.edit(id);
    }

    assertEquals(s.rows(), ["a:posting"]);
    assertEquals([a.count(), s.opened], [1, []]);
});

Deno.test("a retry that fails again has the new reason", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a"), a.run);
    await a.fail();

    s.outbox.retry("a");
    await a.fail(new TypeError("Failed to fetch"));

    assertEquals(s.rows(), ["a:failed"]);
    assertEquals(s.outbox.of("1")[0]?.reason, "Can’t reach the server.");
    assertEquals(s.messages(), [retryToast]);
});

Deno.test("dismissing a failed post removes its row and its toast", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a"), a.run);
    await a.fail();

    s.outbox.dismiss("a");

    assertEquals([s.rows(), s.messages(), s.outbox.holds("a")], [[], [], false]);
});

Deno.test("editing a failed post removes its row and opens the composer on its draft", async () => {
    using s = await setup();
    const a = tries();
    const replyTo = status({ id: "5" });
    s.outbox.send(post("a", { target: { replyTo } }), a.run);
    await a.fail();

    s.outbox.edit("a");

    assertEquals([s.rows(), s.messages()], [[], []]);
    assertEquals(s.opened, [{ replyTo, draftId: "a", accountId: "1" }]);
});

Deno.test("editing a failed post clears the toasts of the account's other rows, which stay", async () => {
    using s = await setup();
    const first = tries();
    const second = tries();
    const other = tries();
    s.outbox.send(post("a"), first.run);
    s.outbox.send(post("b"), second.run);
    s.outbox.send(post("c", { accountId: "2", saved: false }), other.run);
    await first.fail();
    await second.fail();
    await other.fail();

    s.outbox.edit("a");

    assertEquals(s.messages(), [
        "Couldn’t post as @bob. Nope.",
    ]);
    assertEquals(s.rows(), ["b:failed"]);
});

Deno.test("a toast that two failed posts share stays until neither needs it", async () => {
    using s = await setup();
    const first = tries();
    const second = tries();
    s.outbox.send(post("a"), first.run);
    s.outbox.send(post("b"), second.run);
    await first.fail();
    await second.fail();

    s.outbox.dismiss("a");
    const between = s.messages();
    s.outbox.dismiss("b");

    assertEquals(between, [retryToast]);
    assertEquals(s.messages(), []);
});

Deno.test("rows are those of one account, without scheduled posts, which are still held", async () => {
    using s = await setup();
    s.outbox.send(post("a"), tries().run);
    s.outbox.send(post("b", { accountId: "2" }), tries().run);
    s.outbox.send(post("c", { scheduled: true }), tries().run);

    assertEquals(s.rows("1"), ["a:posting"]);
    assertEquals(s.rows("2"), ["b:posting"]);
    assertEquals(s.outbox.holds("c"), true);
});

Deno.test("a scheduled post that is taken is said so, with no new status", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a", { scheduled: true }), a.run);

    await a.schedule();

    assertEquals(s.messages(), ["Scheduled your post."]);
    assertEquals([s.posted, s.announced, s.outbox.posted], [[], [], 1]);
    assertEquals(s.outbox.holds("a"), false);
});

Deno.test("a scheduled post that fails leaves for Drafts, and is said so", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a", { scheduled: true }), a.run);

    await a.fail(apiError("Too soon."));

    assertEquals(s.messages(), ["Couldn’t schedule your post. Too soon. It’s in Drafts."]);
    assertEquals([s.kinds(), s.outbox.holds("a")], [["error"], false]);
});

Deno.test("another account's post is said so by name, taken or not", async () => {
    using s = await setup();
    const taken = tries();
    const refused = tries();
    s.outbox.send(post("a", { accountId: "2" }), taken.run);
    s.outbox.send(post("b", { accountId: "2" }), refused.run);

    await taken.succeed(by("2", { id: "11", in_reply_to_id: "5" }));
    await refused.fail();

    assertEquals(s.messages(), [
        "Posted as @bob.",
        "Couldn’t post as @bob. Nope. It’s in Drafts.",
    ]);
    assertEquals(s.posted, [["11", "2"]]);
    assertEquals([s.announced, s.outbox.replies, s.outbox.holds("b")], [[], [], false]);
});

Deno.test("switching accounts mid-send gets a toast for what would have been a row", async () => {
    using s = await setup();
    const taken = tries();
    const refused = tries();
    s.outbox.send(post("a"), taken.run);
    s.outbox.send(post("b"), refused.run);

    await s.switchTo("2");
    await taken.succeed(by("1", { in_reply_to_id: "5" }));
    await refused.fail();

    assertEquals(s.messages(), [
        "Posted as @alice.",
        "Couldn’t post as @alice. Nope. It’s in Drafts.",
    ]);
    assertEquals(s.announced, ["Posting…", "Posting…"]);
    assertEquals([s.outbox.replies, s.outbox.holds("b")], [[], false]);
});

Deno.test("switching to the posting account mid-send gives it a row", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a", { accountId: "2" }), a.run);

    await s.switchTo("2");
    await a.fail();

    assertEquals(s.rows("2"), ["a:failed"]);
    assertEquals(s.messages(), [retryToast]);
});

Deno.test("replies posted are kept until the account changes", async () => {
    using s = await setup();
    const reply = tries();
    const other = tries();
    s.outbox.send(post("a"), reply.run);
    s.outbox.send(post("b"), other.run);
    await reply.succeed(by("1", { id: "11", in_reply_to_id: "5" }));
    await other.succeed(by("1", { id: "12" }));
    const before = s.outbox.replies;

    await s.switchTo("2");
    await s.switchTo("1");

    assertEquals(before, ["11"]);
    assertEquals(s.outbox.replies, []);
});

Deno.test("signing out drops the account's posts, and a late answer does nothing", async () => {
    using s = await setup();
    const taken = tries();
    const refused = tries();
    const failed = tries();
    s.outbox.send(post("a", { accountId: "2" }), taken.run);
    s.outbox.send(post("b", { accountId: "2" }), refused.run);
    s.outbox.send(post("c"), failed.run);
    await failed.fail();

    await s.signOut("2");
    await taken.succeed();
    await refused.fail();

    assertEquals([s.outbox.holds("a"), s.outbox.holds("b")], [false, false]);
    assertEquals([s.posted, s.messages(), s.outbox.posted], [[], [retryToast], 0]);

    await s.signOut("1");

    assertEquals([s.outbox.holds("c"), s.messages()], [false, []]);
});

Deno.test("an answer that comes as the account is signed out does nothing", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a"), a.run);

    s.signOutAtOnce();
    await a.succeed();

    assertEquals([s.posted, s.messages(), s.outbox.holds("a")], [[], [], false]);
});

Deno.test("a reason is a sentence with no status code", () => {
    for (
        const [thrown, reason] of [
            [apiError("Validation failed", "Too long."), "Validation failed: Too long."],
            [apiError("nope..."), "Nope."],
            [apiError("Why me?"), "Why me?"],
            [apiError('It said "No."'), 'It said "No."'],
            [apiError("长すぎます。"), "长すぎます。"],
            [apiError(""), "The server gave no reason."],
            [new TypeError("x"), "Can’t reach the server."],
            [new Error("It broke. "), "It broke."],
            ["boom", "Boom."],
        ] as const
    ) {
        assertStrictEquals(failureReason(thrown), reason);
    }
});

Deno.test("an unsaved scheduled post has a row, which stays if it fails and says to try again", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a", { scheduled: true, saved: false }), a.run);
    const posting = s.rows();

    await a.fail(apiError("Too soon."));

    assertEquals([posting, s.rows()], [["a:posting"], ["a:failed"]]);
    assertEquals(s.messages(), ["Couldn’t schedule your post. Too soon."]);
});

Deno.test("an unsaved post of another account that fails stays as its row", async () => {
    using s = await setup();
    const now = tries();
    const later = tries();
    s.outbox.send(post("a", { accountId: "2", saved: false }), now.run);
    s.outbox.send(post("b", { accountId: "2", saved: false, scheduled: true }), later.run);

    await now.fail();
    await later.fail();

    assertEquals(s.rows("2"), ["b:failed", "a:failed"]);
    assertEquals(s.messages(), [
        "Couldn’t post as @bob. Nope.",
    ]);
    s.outbox.dismiss("a");
    s.outbox.dismiss("b");
    assertEquals([s.rows("2"), s.messages()], [[], []]);
});
