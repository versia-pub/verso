import { assertEquals } from "@std/assert";
import { createClient, type Status } from "../../api/mod.ts";
import { mediaAttachment, status } from "../../api/testing.ts";
import { settle } from "../../live/testing.ts";
import type { KeyValueStore } from "../../session/context.ts";
import { fakeInstance, memoryStore, type Reply } from "../../session/testing.ts";
import { StatusActions } from "../../store/actions.ts";
import { Store } from "../../store/store.ts";
import { Toasts } from "../../ui/toasts.ts";
import { type Draft, listDrafts } from "./drafts.ts";
import { composeLimits } from "./limits.ts";
import { deleteAndRedraft, type Redrafting } from "./redraft.ts";
import type { ComposerTarget } from "./target.ts";

const POST = "GET /api/v1/statuses/10";
const SOURCE = "GET /api/v1/statuses/10/source";
const PARENT = "GET /api/v1/statuses/8";
const QUOTED = "GET /api/v1/statuses/9";
const DELETE = "DELETE /api/v1/statuses/10";

const REFUSED = "error: Couldn't delete the post.";
const FAILED = "error: Couldn't redraft the post.";
const UNSURE = "error: Couldn't confirm that the post was deleted.";

const quoted = status({ id: "9" });
const full = status({
    media_attachments: [mediaAttachment({ description: "A cat" })],
    poll: {
        id: "p1",
        expires_at: "2026-02-02T00:00:00.000Z",
        expired: false,
        multiple: false,
        votes_count: 0,
        voters_count: 0,
        options: [{ title: "Tea", votes_count: 0 }, { title: "Coffee", votes_count: 0 }],
        emojis: [],
    },
    in_reply_to_id: "8",
    quote: { state: "accepted", quoted_status: quoted },
});

const source = { id: "10", text: "Hello", spoiler_text: "", content_type: "text/markdown" };

const offline = (): never => {
    throw new TypeError("offline");
};

/** The messages shown, which it dismisses so no timer is left running. */
const messagesOf = (toasts: Toasts): string[] =>
    toasts.items.map(({ id, kind, message }) => {
        toasts.dismiss(id);

        return `${kind}: ${message}`;
    });

/** A device that fails to write from the `after`th write on. */
const failingDevice = (after: number): KeyValueStore => {
    const device = memoryStore();
    let writes = 0;

    return {
        ...device,
        setItem: (key, value) => {
            if (++writes > after) throw new Error("full");
            device.setItem(key, value);
        },
    };
};

type Options = {
    readonly post?: Status;
    readonly replies?: Record<string, Reply | (() => Reply)>;
    readonly device?: KeyValueStore;
    readonly focal?: boolean;
};

/** A redraft of the post `10` by account `1`, on the page `/a`, on a fake instance. */
const setup = (
    { post = status(), replies = {}, device = memoryStore(), focal = false }: Options = {},
) => {
    const { fetch, seen } = fakeInstance({
        [POST]: { body: post },
        [SOURCE]: { body: source },
        [PARENT]: { body: status({ id: "8" }) },
        [QUOTED]: { body: quoted },
        [DELETE]: { body: post },
        ...replies,
    });
    const client = createClient("https://social.example", { fetch });
    const store = new Store();
    store.addStatus(post);
    const actions = new StatusActions(store, client.statuses);
    const toasts = new Toasts();
    const opened: ComposerTarget[] = [];
    const events: string[] = [];
    const state = { currentId: "1", path: "/a", isOpen: false };
    const context: Redrafting = {
        client,
        accountId: "1",
        currentId: () => state.currentId,
        limits: composeLimits(undefined),
        device,
        actions,
        store,
        composer: {
            get isOpen() {
                return state.isOpen;
            },
            open: (target = {}) => {
                events.push("open");
                opened.push(target);
            },
        },
        toasts,
        focal,
        path: () => state.path,
        leave: async () => {
            await new Promise((resolve) => setTimeout(resolve));
            events.push("left");
        },
    };

    return {
        context,
        state,
        events,
        opened,
        /** Presses the button of the toast, and waits for what it runs. */
        press: async () => {
            toasts.press(toasts.items[0].id);
            // Leaving the page takes a task of its own.
            await settle();
            await settle();
        },
        run: () => deleteAndRedraft("10", context),
        messages: () => messagesOf(toasts),
        drafts: (): Draft[] => listDrafts(device, "1"),
        deletes: () =>
            seen.filter(({ method }) => method === "DELETE").map(({ url }) => url.search),
        kept: () => store.status("10") !== undefined,
    };
};

Deno.test("redrafting keeps everything the post had, and opens a new draft of it", async () => {
    const app = setup({ post: full });

    await app.run();

    const [draft] = app.drafts();
    assertEquals(
        [
            draft?.text,
            draft?.media.map(({ id, description }) => [id, description]),
            draft?.poll?.options,
            draft?.inReplyToId,
            draft?.quotedStatusId,
            draft?.editing,
        ],
        ["Hello", [["m1", "A cat"]], ["Tea", "Coffee"], "8", "9", null],
    );
    const [target] = app.opened;
    assertEquals(
        [target?.draftId, target?.accountId, target?.replyTo?.id, target?.quoteOf?.id],
        [draft?.id, "1", "8", "9"],
    );
    assertEquals(target?.draft, undefined);
    assertEquals([app.deletes(), app.kept(), app.messages()], [[""], false, []]);
});

Deno.test("the draft is stored before the post is deleted", async () => {
    const device = memoryStore();
    let atDelete: number | undefined;
    const app = setup({
        device,
        replies: {
            [DELETE]: () => {
                atDelete = listDrafts(device, "1").length;

                return { body: status() };
            },
        },
    });

    await app.run();

    assertEquals(atDelete, 1);
});

Deno.test("a post with only media is redrafted with it", async () => {
    const app = setup({
        post: status({ content: "", media_attachments: [mediaAttachment()] }),
        replies: { [SOURCE]: { body: { ...source, text: "" } } },
    });

    await app.run();

    assertEquals(app.drafts().map(({ text, media }) => [text, media.length]), [["", 1]]);
});

Deno.test("a replied-to or quoted post that is gone doesn't stop it", async () => {
    const app = setup({
        post: full,
        replies: { [PARENT]: { status: 404 }, [QUOTED]: { status: 404 } },
    });

    await app.run();

    const [target] = app.opened;
    assertEquals([target?.replyTo, target?.quoteOf, app.kept()], [undefined, undefined, false]);
});

const FETCHES: [string, NonNullable<Options["replies"]>][] = [
    ["the post", { [POST]: { status: 500 } }],
    ["the source", { [SOURCE]: { status: 500 } }],
    ["the replied-to post", { [PARENT]: { status: 500 } }],
    ["the quoted post", { [QUOTED]: { status: 500 } }],
];

for (const [name, replies] of FETCHES) {
    Deno.test(`nothing is deleted when fetching ${name} fails`, async () => {
        const app = setup({ post: full, replies });

        await app.run();

        assertEquals(
            [app.deletes(), app.kept(), app.drafts(), app.opened, app.messages()],
            [[], true, [], [], [FAILED]],
        );
    });
}

Deno.test("a post that is gone leaves the store and makes no draft", async () => {
    const app = setup({ replies: { [POST]: { status: 404 } } });

    await app.run();

    assertEquals(
        [app.deletes(), app.kept(), app.drafts(), app.opened, app.messages()],
        [[], false, [], [], ["error: This post has been deleted."]],
    );
});

for (const code of [403, 422, 429]) {
    Deno.test(`a delete refused with ${code} keeps the post and leaves no draft`, async () => {
        const app = setup({ replies: { [DELETE]: { status: code } }, focal: true });

        await app.run();

        assertEquals(
            [app.kept(), app.drafts(), app.events, app.messages()],
            [true, [], [], [REFUSED]],
        );
    });
}

Deno.test("a delete that finds the post gone counts as deleted", async () => {
    const app = setup({ replies: { [DELETE]: { status: 404 } } });

    await app.run();

    assertEquals(
        [app.kept(), app.drafts().length, app.opened.length, app.messages()],
        [false, 1, 1, []],
    );
});

for (const [name, reply] of [["no answer", offline], ["a 504", { status: 504 }]] as const) {
    Deno.test(`a delete with ${name} keeps the post and the draft, and says where it is`, async () => {
        const app = setup({ replies: { [DELETE]: reply }, focal: true });

        await app.run();

        assertEquals(
            [app.kept(), app.drafts().length, app.events, app.messages()],
            [true, 1, [], [`${UNSURE} The draft is in Drafts.`]],
        );
    });
}

Deno.test("a draft the device can't store is handed to the composer", async () => {
    const app = setup({ device: failingDevice(0) });

    await app.run();

    assertEquals(app.opened.map(({ draft, draftId }) => [draft?.text, draft?.id === draftId]), [
        ["Hello", true],
    ]);
    assertEquals([app.kept(), app.messages()], [false, []]);
});

Deno.test("with no answer to the delete, an unstored draft is opened so its text is kept", async () => {
    const app = setup({ device: failingDevice(0), replies: { [DELETE]: offline } });

    await app.run();

    assertEquals(app.opened.map(({ draft }) => draft?.text), ["Hello"]);
    assertEquals(app.messages(), [UNSURE]);
});

Deno.test("a refused delete of an unstored draft opens nothing", async () => {
    const app = setup({ device: failingDevice(0), replies: { [DELETE]: { status: 403 } } });

    await app.run();

    assertEquals([app.kept(), app.opened, app.messages()], [true, [], [REFUSED]]);
});

Deno.test("a refused delete is still said when the draft can't be removed", async () => {
    const app = setup({ device: failingDevice(1), replies: { [DELETE]: { status: 403 } } });

    await app.run();

    assertEquals([app.drafts().length, app.kept(), app.messages()], [1, true, [REFUSED]]);
});

Deno.test("a second redraft while one runs does nothing", async () => {
    const app = setup();

    await Promise.all([app.run(), app.run()]);

    assertEquals([app.deletes().length, app.drafts().length, app.opened.length], [1, 1, 1]);

    await app.run();

    assertEquals(app.deletes().length, 2);
});

Deno.test("while the post is already being deleted, it opens nothing and keeps the draft", async () => {
    const app = setup({ focal: true });

    await deleteAndRedraft("10", {
        ...app.context,
        actions: { delete: () => Promise.resolve(false) },
    });

    assertEquals(
        [app.events, app.drafts().length, app.kept(), app.messages()],
        [[], 1, true, []],
    );
});

Deno.test("a composer opened meanwhile isn't replaced", async () => {
    const app = setup();
    app.state.isOpen = true;

    await app.run();

    assertEquals(app.opened, []);
    assertEquals(app.messages(), ["info: Post deleted. The draft is in Drafts."]);
});

Deno.test("an unstored draft replaces a composer opened meanwhile", async () => {
    const app = setup({ device: failingDevice(0) });
    app.state.isOpen = true;

    await app.run();

    assertEquals([app.opened.length, app.messages()], [1, []]);
});

Deno.test("after an account switch the draft stays with its account, unopened", async () => {
    const app = setup();
    app.state.currentId = "2";

    await app.run();

    assertEquals([app.drafts().length, app.opened, app.messages()], [1, [], []]);
});

Deno.test("on the post's own page it leaves before the composer opens", async () => {
    const app = setup({ focal: true });

    await app.run();

    assertEquals(app.events, ["left", "open"]);
});

Deno.test("it stays on the page for another post, or once the viewer has left", async () => {
    const other = setup();
    await other.run();
    const away = setup({ focal: true });

    const done = away.run();
    away.state.path = "/b";
    await done;

    assertEquals([other.events, away.events], [["open"], ["open"]]);
});

/** Answers `first` once, and then as the server would. */
const once = (first: Reply): () => Reply => {
    let asked = false;

    return () => {
        const reply = asked ? { body: status() } : first;
        asked = true;

        return reply;
    };
};

Deno.test("a Retry after the post couldn't be fetched redrafts it", async () => {
    const app = setup({ replies: { [POST]: once({ status: 500 }) } });
    await app.run();

    await app.press();

    assertEquals([app.deletes().length, app.opened.length, app.messages()], [1, 1, []]);
});

Deno.test("a Retry after a refused delete redrafts it, and leaves only the post's page", async () => {
    for (const [path, events] of [["/a", ["left", "open"]], ["/b", ["open"]]] as const) {
        const app = setup({ replies: { [DELETE]: once({ status: 403 }) }, focal: true });
        await app.run();
        app.state.path = path;

        await app.press();

        assertEquals([app.deletes().length, app.events, app.messages()], [2, events, []]);
    }
});

Deno.test("a Retry of a refused delete does nothing for another account", async () => {
    const app = setup({ replies: { [DELETE]: once({ status: 403 }) } });
    await app.run();
    app.state.currentId = "2";

    await app.press();

    assertEquals([app.deletes().length, app.kept()], [1, true]);
});
