import { assertEquals } from "@std/assert";
import { createClient, type Status } from "../../api/mod.ts";
import { status } from "../../api/testing.ts";
import { settle } from "../../live/testing.ts";
import type { KeyValueStore } from "../../session/context.ts";
import { memoryStore, type Reply } from "../../session/testing.ts";
import { importRunes } from "../../testing/runes.ts";
import { type Draft, emptyDraft, listDrafts, saveDraft } from "./drafts.ts";
import { fakeServer } from "./testing.ts";

const { saveEdit } = await importRunes<typeof import("./save-edit.ts")>(
    import.meta.resolve("./save-edit.ts"),
);

const draft: Draft = {
    ...emptyDraft("public"),
    id: "edit-10",
    text: "New",
    editing: { id: "10", base: null },
};

type Options = {
    readonly store?: KeyValueStore;
    readonly answer?: Reply;
    /** Runs while the server has the request. */
    readonly meanwhile?: () => void;
    readonly closed?: boolean;
    readonly draft?: Draft;
};

const save = async (options: Options = {}) => {
    const { store = memoryStore(), answer = { body: status() }, closed = false } = options;
    const messages: string[] = [];
    const added: Status[] = [];
    const retries: (() => void)[] = [];
    let requests = 0;
    const { fetch } = fakeServer({
        "PUT /api/v1/statuses/10": () => {
            options.meanwhile?.();

            return ++requests === 1 ? answer : { body: status() };
        },
    });
    const saved = await saveEdit(options.draft ?? draft, {
        app: {
            session: { currentId: "1" },
            toasts: {
                show: (message, _, action) => {
                    if (action !== undefined) retries.push(action.run);

                    return messages.push(message);
                },
            },
            store: { store: { addStatus: (next) => (added.push(next), next.id) } },
        },
        store,
        accountId: "1",
        client: createClient("https://social.example", { fetch }),
        statusId: "10",
        closed: () => closed,
    });

    /** Presses the latest Retry, and waits for what it sends. */
    const retry = async (): Promise<void> => {
        retries.at(-1)?.();
        await settle();
    };

    return { saved, store, messages, added, retries, retry, requests: () => requests };
};

/** A store holding an older version of the draft, whose writes fail from the call `from` on. */
const failingStore = (from: number): KeyValueStore => {
    const store = memoryStore();
    saveDraft(store, "1", { ...draft, text: "Older" });
    let writes = 0;

    return {
        ...store,
        setItem: (key, value) => {
            if (++writes >= from) throw new Error("quota");
            store.setItem(key, value);
        },
    };
};

Deno.test("a saved edit leaves no draft and is stored for the current account", async () => {
    const { saved, store, added } = await save();

    assertEquals(saved, true);
    assertEquals(listDrafts(store, "1"), []);
    assertEquals(added.map(({ id }) => id), ["10"]);
});

Deno.test("an older version that stayed on the device goes once the edit is saved", async () => {
    let writes = 0;
    const store = memoryStore();
    saveDraft(store, "1", { ...draft, text: "Older" });

    await save({
        store: {
            ...store,
            setItem: (key, value) => {
                if (writes++ === 0) throw new Error("quota");
                store.setItem(key, value);
            },
        },
    });

    assertEquals(listDrafts(store, "1"), []);
});

Deno.test("a draft another tab changed meanwhile is kept", async () => {
    const store = memoryStore();

    await save({
        store,
        meanwhile: () => {
            saveDraft(
                store,
                "1",
                { ...draft, text: "Theirs" },
                () => new Date("2100-01-01T00:00:00Z"),
            );
        },
    });

    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["Theirs"]);
});

Deno.test("a draft that can't be deleted is said to still be there", async () => {
    const { saved, messages } = await save({ store: failingStore(2) });

    assertEquals(saved, true);
    assertEquals(messages, ["Couldn’t remove the sent draft from this device.", "Post edited."]);
});

const refused: Reply = { status: 500, body: { error: "Nope." } };

Deno.test("a failure after closing doesn't point to Drafts if the draft wasn't stored", async () => {
    const { saved, messages } = await save({
        store: failingStore(1),
        answer: refused,
        closed: true,
    });

    assertEquals(saved, false);
    assertEquals(messages, [
        "Couldn’t keep your draft on this device.",
        "Couldn’t save your changes. Nope.",
    ]);
});

Deno.test("a Retry after closing saves the same draft again", async () => {
    const { store, messages, added, retry, requests } = await save({
        answer: refused,
        closed: true,
    });

    await retry();

    assertEquals([requests(), added.length, listDrafts(store, "1")], [2, 1, []]);
    assertEquals(messages.at(-1), "Post edited.");
});

Deno.test("a Retry doesn't save over a draft that was changed since", async () => {
    const { store, retry, requests } = await save({ answer: refused, closed: true });
    saveDraft(store, "1", { ...draft, text: "Newer" }, () => new Date("2100-01-01T00:00:00Z"));

    await retry();

    assertEquals(requests(), 1);
    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["Newer"]);
});

Deno.test("an open composer's failure has no Retry, as it has its own button", async () => {
    const { retries } = await save({ answer: refused });

    assertEquals(retries, []);
});
