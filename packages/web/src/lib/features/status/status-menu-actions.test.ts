import { assertEquals } from "@std/assert";
import { ApiError, createClient, type Status } from "../../api/mod.ts";
import { status } from "../../api/testing.ts";
import { fakeInstance, type Reply } from "../../session/testing.ts";
import { type ActionApi, StatusActions } from "../../store/actions.ts";
import { Store } from "../../store/store.ts";
import { settle } from "../../live/testing.ts";
import { Toasts } from "../../ui/toasts.ts";
import type { ComposerTarget } from "../compose/target.ts";
import { pinnedFeedName } from "../profile/sources.ts";
import {
    copy,
    copyResponse,
    finishDelete,
    openEdit,
    setConversationMuted,
    setPinned,
} from "./status-menu-actions.ts";

/** The messages shown, which it dismisses so no timer is left running. */
const messagesOf = (toasts: Toasts): string[] =>
    toasts.items.map(({ id, kind, message }) => {
        toasts.dismiss(id);

        return `${kind}: ${message}`;
    });

/** A clipboard that keeps what is written to it, or refuses. */
const clipboard = (refuse = false) => {
    const written: string[] = [];
    const writeText = (text: string): Promise<void> => {
        if (refuse) return Promise.reject(new Error("denied"));
        written.push(text);

        return Promise.resolve();
    };
    // Takes the items of the fake `ClipboardItem`.
    const write = async (items: ClipboardItems): Promise<void> => {
        const [item] = items as unknown as { data: Record<string, Promise<Blob>> }[];
        await writeText(await (await item.data["text/plain"]).text());
    };

    return { written, writeText, write };
};

/** Runs `test` with a `ClipboardItem` as browsers have it, or with none. */
const withClipboardItem = async (present: boolean, test: () => Promise<void>): Promise<void> => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "ClipboardItem");
    class Item {
        constructor(readonly data: Record<string, Promise<Blob>>) {}
    }
    Object.defineProperty(globalThis, "ClipboardItem", {
        value: present ? Item : undefined,
        configurable: true,
    });
    try {
        await test();
    } finally {
        if (original === undefined) Reflect.deleteProperty(globalThis, "ClipboardItem");
        else Object.defineProperty(globalThis, "ClipboardItem", original);
    }
};

const COPIES = [
    { what: "link", done: "Link copied.", failed: "Couldn’t copy the link." },
    {
        what: "originalLink",
        done: "Original link copied.",
        failed: "Couldn’t copy the original link.",
    },
    { what: "text", done: "Text copied.", failed: "Couldn’t copy the text." },
] as const;

for (const { what, done, failed } of COPIES) {
    Deno.test(`copying the ${what} writes it and says how it went`, async () => {
        const toasts = new Toasts();
        const target = clipboard();

        await copy(what, "a", target, toasts);
        const worked = messagesOf(toasts);
        await copy(what, "a", clipboard(true), toasts);
        const refused = messagesOf(toasts);
        await copy(what, "a", undefined, toasts);

        assertEquals([target.written, worked], [["a"], [`info: ${done}`]]);
        assertEquals([refused, messagesOf(toasts)], [[`error: ${failed}`], [`error: ${failed}`]]);
    });
}

Deno.test("a Retry of a copy says it worked once it does", async () => {
    const toasts = new Toasts();
    let refused = true;
    const target = {
        writeText: () => refused ? Promise.reject(new Error("no")) : Promise.resolve(),
    };

    await copy("link", "a", target, toasts);
    refused = false;
    toasts.press(toasts.items[0].id);
    await settle();

    assertEquals(messagesOf(toasts), ["info: Link copied."]);
});

const body = { id: "10", newer_field: true };

for (const present of [true, false]) {
    const how = present ? "as an item" : "as text";

    Deno.test(`the response is copied ${how}, formatted`, async () => {
        const toasts = new Toasts();
        const target = clipboard();

        await withClipboardItem(
            present,
            () => copyResponse("10", () => Promise.resolve(body), target, toasts),
        );

        assertEquals(target.written, [JSON.stringify(body, null, 2)]);
        assertEquals(messagesOf(toasts), ["info: API response copied."]);
    });

    Deno.test(`a response that can't be fetched and copied ${how} says so`, async () => {
        const toasts = new Toasts();
        const target = clipboard();

        await withClipboardItem(
            present,
            () => copyResponse("10", () => Promise.reject(new Error("offline")), target, toasts),
        );

        assertEquals(target.written, []);
        assertEquals(messagesOf(toasts), ["error: Couldn’t copy the API response."]);
    });
}

Deno.test("copying the response again while it is fetched does nothing", async () => {
    const toasts = new Toasts();
    const target = clipboard();
    const fetch = Promise.withResolvers<unknown>();
    let fetches = 0;
    const get = () => {
        fetches++;

        return fetch.promise;
    };

    await withClipboardItem(true, async () => {
        const first = copyResponse("10", get, target, toasts);
        await copyResponse("10", get, target, toasts);
        const during = messagesOf(toasts);
        fetch.resolve(body);
        await first;

        assertEquals([fetches, during, target.written.length], [1, [], 1]);
        assertEquals(messagesOf(toasts), ["info: API response copied."]);
        await copyResponse("10", get, target, toasts);
        assertEquals([fetches, messagesOf(toasts).length], [2, 1]);
    });
});

Deno.test("a Retry of the response copy fetches it again", async () => {
    const toasts = new Toasts();
    const target = clipboard();
    let fetches = 0;
    const get = () => ++fetches === 1 ? Promise.reject(new Error("no")) : Promise.resolve(body);

    await withClipboardItem(true, async () => {
        await copyResponse("10", get, target, toasts);
        toasts.press(toasts.items[0].id);
        await settle();
    });

    assertEquals([fetches, target.written.length], [2, 1]);
    assertEquals(messagesOf(toasts), ["info: API response copied."]);
});

Deno.test("copying the response again during its Retry leaves the Retry to report", async () => {
    const toasts = new Toasts();
    const target = clipboard();
    const retry = Promise.withResolvers<unknown>();
    let fetches = 0;
    const get = () => ++fetches === 1 ? Promise.reject(new Error("no")) : retry.promise;

    await withClipboardItem(true, async () => {
        await copyResponse("10", get, target, toasts);
        toasts.press(toasts.items[0].id);
        await copyResponse("10", get, target, toasts);
        retry.reject(new Error("no"));
        await settle();
    });

    assertEquals(fetches, 2);
    assertEquals(messagesOf(toasts), ["error: Couldn’t copy the API response."]);
});

Deno.test("with no clipboard the response isn't fetched", async () => {
    const toasts = new Toasts();
    let fetched = false;

    await copyResponse("10", () => Promise.resolve(fetched = true), undefined, toasts);

    assertEquals(fetched, false);
    assertEquals(messagesOf(toasts), ["error: Couldn’t copy the API response."]);
});

/** Actions over a store with one status, whose calls answer `reply` or fail with `failure`. */
const acting = ({ reply, failure }: { reply?: Partial<Status>; failure?: Error } = {}) => {
    const store = new Store();
    store.addStatus(status({ muted: false, pinned: false }));
    const toasts = new Toasts();
    const calls: string[] = [];
    const call = (method: string) => (): Promise<Status> => {
        calls.push(method);

        return failure === undefined ? Promise.resolve(status(reply)) : Promise.reject(failure);
    };
    const actions = new StatusActions(
        store,
        {
            mute: call("mute"),
            unmute: call("unmute"),
            pin: call("pin"),
            unpin: call("unpin"),
        } as unknown as ActionApi,
    );

    return { store, toasts, calls, actions };
};

const refusal = (code: number): ApiError => new ApiError(code, "no", undefined, undefined);

Deno.test("muting and unmuting a conversation store the answer and say so", async () => {
    const { store, toasts, calls, actions } = acting({ reply: { muted: true } });

    await setConversationMuted("10", true, actions, store, toasts);
    const muted = store.status("10")?.muted;
    await setConversationMuted("10", false, actions, store, toasts);

    assertEquals([calls, muted], [["mute", "unmute"], true]);
    assertEquals(messagesOf(toasts), ["info: Conversation muted.", "info: Conversation unmuted."]);
});

Deno.test("a refused conversation mute says so, and a second press says nothing", async () => {
    const { store, toasts, calls, actions } = acting({ failure: refusal(500) });

    await Promise.all([
        setConversationMuted("10", true, actions, store, toasts),
        setConversationMuted("10", true, actions, store, toasts),
    ]);

    assertEquals(calls, ["mute"]);
    assertEquals(messagesOf(toasts), ["error: Couldn’t mute the conversation."]);
});

/** The messages shown, and what each one's button says. */
const shownBy = (toasts: Toasts): (string | undefined)[][] =>
    toasts.items.map(({ message, action }) => [message, action?.label]);

/** Presses the button of the newest message, and waits for what it starts. */
const pressUndo = async (toasts: Toasts): Promise<void> => {
    toasts.press(toasts.items[toasts.items.length - 1].id);
    await settle();
};

Deno.test("Undo of a muted conversation unmutes it", async () => {
    const { store, toasts, calls, actions } = acting({ reply: { muted: true } });
    await setConversationMuted("10", true, actions, store, toasts);
    const offered = shownBy(toasts);

    await pressUndo(toasts);

    assertEquals(offered, [["Conversation muted.", "Undo"]]);
    assertEquals(calls, ["mute", "unmute"]);
    assertEquals(shownBy(toasts), [["Conversation unmuted.", undefined]]);
    messagesOf(toasts);
});

Deno.test("an Undo ignored for a call still running says it failed", async () => {
    const { store, toasts } = acting();
    const answers = [true, false];
    const actions = { muteConversation: () => Promise.resolve(answers.shift() ?? false) };
    await setConversationMuted("10", true, actions, store, toasts);
    store.addStatus(status({ muted: true }));

    await pressUndo(toasts);

    assertEquals(messagesOf(toasts), ["error: Couldn’t unmute the conversation."]);
});

/** The viewer's post, and its pinned feed, loaded with `ids` unless there are none to load. */
const pinning = (options: Parameters<typeof acting>[0], ids?: string[]) => {
    const context = acting(options);
    const feed = context.store.feed(
        pinnedFeedName(status().account.id),
        () => Promise.resolve([]),
    );
    if (ids !== undefined) feed.seed(ids);
    const set = (pin: boolean) =>
        setPinned(status(), pin, context.actions, context.store, context.toasts);

    return { ...context, feed, set };
};

Deno.test("pinning and unpinning show in the loaded pinned posts", async () => {
    const { toasts, feed, set } = pinning({ reply: { pinned: true } }, ["7"]);

    await set(true);
    const pinned = [...feed.ids];
    await set(false);

    assertEquals([pinned, [...feed.ids]], [["10", "7"], ["7"]]);
    assertEquals(messagesOf(toasts), [
        "info: Pinned to your profile.",
        "info: Unpinned from your profile.",
    ]);
});

for (
    const { name, pin, before, after } of [
        { name: "a pin takes it out of", pin: true, before: ["7"], after: ["7"] },
        { name: "an unpin puts it back in", pin: false, before: ["10", "7"], after: ["10", "7"] },
    ]
) {
    Deno.test(`Undo of ${name} the pinned posts`, async () => {
        const { store, toasts, calls, feed, set } = pinning({ reply: { pinned: pin } }, before);
        store.addStatus(status({ pinned: !pin }));
        await set(pin);

        await pressUndo(toasts);

        assertEquals(calls, pin ? ["pin", "unpin"] : ["unpin", "pin"]);
        assertEquals([...feed.ids], after);
        assertEquals(toasts.items.map(({ action }) => action), [undefined]);
        messagesOf(toasts);
    });
}

Deno.test("pinned posts that haven't loaded are left to load", async () => {
    const { feed, set, toasts } = pinning({ reply: { pinned: true } });

    await set(true);

    assertEquals([[...feed.ids], messagesOf(toasts).length], [[], 1]);
});

Deno.test("a pin over the limit says to unpin one, and pins nothing", async () => {
    const { feed, set, toasts } = pinning({ failure: refusal(422) }, ["7"]);

    await set(true);
    await set(false);

    assertEquals([...feed.ids], ["7"]);
    assertEquals(messagesOf(toasts), [
        "error: You can’t pin any more posts. Unpin one first.",
        "error: Couldn’t unpin the post.",
    ]);
});

Deno.test("a second pin while one runs says nothing", async () => {
    const { calls, set, toasts } = pinning({ reply: { pinned: true } }, []);

    await Promise.all([set(true), set(true)]);

    assertEquals([calls, messagesOf(toasts)], [["pin"], ["info: Pinned to your profile."]]);
});

Deno.test("a second pin while one runs doesn't show a pin the server then refuses", async () => {
    const { feed, set, toasts } = pinning({ failure: refusal(500) }, ["7"]);

    await Promise.all([set(true), set(true)]);

    assertEquals([...feed.ids], ["7"]);
    assertEquals(messagesOf(toasts), ["error: Couldn’t pin the post."]);
});

/** A load that is held open across a pin or unpin of the post in the pinned posts. */
const overtaken = async (pin: boolean, before: string[] | undefined) => {
    const context = acting({ reply: { pinned: pin } });
    const loads: PromiseWithResolvers<Status[]>[] = [];
    const feed = context.store.feed(pinnedFeedName(status().account.id), () => {
        const load = Promise.withResolvers<Status[]>();
        loads.push(load);

        return load.promise;
    });
    if (before !== undefined) feed.seed(before);
    const older = feed.loadNewest();

    await setPinned(status(), pin, context.actions, context.store, context.toasts);
    messagesOf(context.toasts);

    return { feed, loads, older };
};

const pins = (...ids: string[]): Status[] => ids.map((id) => status({ id }));

for (
    const { name, pin, before, stale, fresh } of [
        { name: "a pin", pin: true, before: ["7"], stale: ["7"], fresh: ["10", "7"] },
        { name: "a first load and a pin", pin: true, before: undefined, stale: [], fresh: ["10"] },
        { name: "an unpin", pin: false, before: ["10", "7"], stale: ["10", "7"], fresh: ["7"] },
    ]
) {
    Deno.test(`pinned posts loading across ${name} end up as they are after it`, async () => {
        const { feed, loads, older } = await overtaken(pin, before);

        loads[0].resolve(pins(...stale));
        await older;
        loads[1]?.resolve(pins(...fresh));
        await new Promise((resolve) => setTimeout(resolve));

        assertEquals([loads.length, [...feed.ids], [...feed.incoming]], [2, fresh, []]);
    });
}

/** Deletes on the page `/a`, ending on `after`, and gives the messages and whether it left. */
const deletion = async (deleted: Promise<boolean>, focal: boolean, after = "/a") => {
    const toasts = new Toasts();
    let path = "/a";
    let left = false;

    const done = finishDelete(() => deleted, {
        id: "10",
        toasts,
        focal,
        path: () => path,
        leave: () => left = true,
    });
    path = after;
    await done;

    return { messages: messagesOf(toasts), left };
};

Deno.test("deleting the post the page is about says so and leaves the page", async () => {
    assertEquals(await deletion(Promise.resolve(true), true), {
        messages: ["info: Post deleted."],
        left: true,
    });
});

Deno.test("deleting stays on the page for another post, or once the viewer has left", async () => {
    assertEquals((await deletion(Promise.resolve(true), false)).left, false);
    assertEquals((await deletion(Promise.resolve(true), true, "/b")).left, false);
});

Deno.test("a delete the server refuses says so and stays", async () => {
    assertEquals(await deletion(Promise.reject(new Error("no")), true), {
        messages: ["error: Couldn’t delete the post."],
        left: false,
    });
});

Deno.test("a repeated delete says nothing and stays, as the first one is still running", async () => {
    assertEquals(await deletion(Promise.resolve(false), true), { messages: [], left: false });
});

/** Opens the post `10` of account `1` to edit it, on an instance that answers with `replies`. */
const editing = (replies: Record<string, Reply> = {}) => {
    const { fetch, seen } = fakeInstance({
        "GET /api/v1/statuses/10": { body: status() },
        "GET /api/v1/statuses/10/source": {
            body: { id: "10", text: "Hello", spoiler_text: "", content_type: "text/markdown" },
        },
        ...replies,
    });
    const store = new Store();
    store.addStatus(status());
    const toasts = new Toasts();
    const opened: ComposerTarget[] = [];
    const state = { currentId: "1", isOpen: false };
    const edit = (): Promise<void> =>
        openEdit("10", {
            client: createClient("https://social.example", { fetch }),
            accountId: "1",
            currentId: () => state.currentId,
            store,
            composer: {
                get isOpen() {
                    return state.isOpen;
                },
                open: (target = {}) => void opened.push(target),
            },
            toasts,
        });

    return { seen, store, toasts, opened, state, edit };
};

Deno.test("editing opens the composer on the post, once for a double click", async () => {
    const { seen, toasts, opened, edit } = editing();

    await Promise.all([edit(), edit()]);

    assertEquals(opened.map(({ accountId, edit }) => [accountId, edit?.status.id]), [["1", "10"]]);
    assertEquals([seen.length, messagesOf(toasts)], [2, []]);
});

Deno.test("editing a post that is gone says so and removes it", async () => {
    const { store, toasts, opened, edit } = editing({
        "GET /api/v1/statuses/10": { status: 404 },
    });

    await edit();

    assertEquals([opened, store.status("10")], [[], undefined]);
    assertEquals(messagesOf(toasts), ["error: This post has been deleted."]);
});

Deno.test("a post that can't be fetched to edit says so, and can be tried again", async () => {
    const { seen, store, toasts, opened, edit } = editing({
        "GET /api/v1/statuses/10/source": { status: 500 },
    });

    await edit();
    await edit();

    assertEquals([opened, store.status("10")?.id, seen.length], [[], "10", 4]);
    assertEquals(messagesOf(toasts), ["error: Couldn’t open the post to edit."]);
});

Deno.test("editing doesn't open over a newer composer, or for another account", async () => {
    const busy = editing();
    busy.state.isOpen = true;
    const switched = editing();

    await busy.edit();
    const done = switched.edit();
    switched.state.currentId = "2";
    await done;

    assertEquals([busy.opened, switched.opened], [[], []]);
});

Deno.test("a Retry of a delete deletes again, and leaves only the post's page", async () => {
    for (const [after, leaves] of [["/a", 1], ["/b", 0]] as const) {
        const toasts = new Toasts();
        let path = "/a";
        let deletes = 0;
        let left = 0;
        await finishDelete(
            () => ++deletes === 1 ? Promise.reject(new Error("no")) : Promise.resolve(true),
            { id: "10", toasts, focal: true, path: () => path, leave: () => left++ },
        );
        path = after;

        toasts.press(toasts.items[0].id);
        await settle();

        assertEquals([deletes, left, messagesOf(toasts)], [2, leaves, ["info: Post deleted."]]);
    }
});

Deno.test("a repeated delete during a Retry leaves the Retry to report", async () => {
    const toasts = new Toasts();
    const retried = Promise.withResolvers<boolean>();
    let deletes = 0;
    const remove = () => ++deletes === 1 ? Promise.reject(new Error("no")) : retried.promise;
    const run = () =>
        finishDelete(remove, {
            id: "10",
            toasts,
            focal: false,
            path: () => "/a",
            leave: () => {},
        });
    await run();

    toasts.press(toasts.items[0].id);
    await run();
    retried.reject(new Error("still no"));
    await settle();

    assertEquals([deletes, messagesOf(toasts)], [2, ["error: Couldn’t delete the post."]]);
});
