import { assertEquals, assertRejects } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import type { Relationship } from "../../api/mod.ts";
import { relationship, status } from "../../api/testing.ts";
import { RelationshipActions, type RelationshipApi } from "../../store/relationship-actions.ts";
import { settle } from "../../live/testing.ts";
import { Store } from "../../store/store.ts";
import { Toasts } from "../../ui/toasts.ts";
import {
    changeRelationship,
    confirmChoice,
    type RelationshipChoice,
    relationshipDone,
    relationshipLoad,
} from "./status-menu-relationship.ts";

/** The messages shown, which it dismisses so no timer is left running. */
const messagesOf = (toasts: Toasts): string[] =>
    toasts.items.map(({ id, kind, message }) => {
        toasts.dismiss(id);

        return `${kind}: ${message}`;
    });

const RELATIONSHIP_MESSAGES: {
    choice: RelationshipChoice;
    before?: Partial<Relationship>;
    after?: Partial<Relationship>;
    message: string;
}[] = [
    { choice: "follow", after: { following: true }, message: "Following @bob." },
    { choice: "follow", after: { requested: true }, message: "Follow request sent to @bob." },
    { choice: "unfollow", before: { following: true }, message: "Unfollowed @bob." },
    { choice: "unfollow", before: { requested: true }, message: "Follow request withdrawn." },
    { choice: "mute", message: "Muted @bob." },
    { choice: "unmute", message: "Unmuted @bob." },
    { choice: "block", message: "Blocked @bob." },
    { choice: "unblock", message: "Unblocked @bob." },
];

for (const { choice, before, after, message } of RELATIONSHIP_MESSAGES) {
    Deno.test(`after ${choice} the viewer is told "${message}"`, () => {
        const said = relationshipDone(choice, "@bob", relationship(before), relationship(after));

        assertEquals(said, message);
    });
}

/** Real relationship actions, with calls that stay open until the test settles them. */
const relating = (stored: Partial<Relationship> = {}) => {
    const store = new Store();
    store.addRelationship(relationship(stored));
    const toasts = new Toasts();
    const calls: PromiseWithResolvers<Relationship>[] = [];
    const call = () => {
        const reply = Promise.withResolvers<Relationship>();
        calls.push(reply);

        return reply.promise;
    };
    const relationships = new RelationshipActions(
        store,
        { follow: call, unfollow: call, mute: call } as unknown as RelationshipApi,
    );
    const change = (choice: RelationshipChoice) =>
        changeRelationship(choice, { id: "2", handle: "@bob" }, {
            relationships,
            store,
            toasts,
            listsOf: () => Promise.resolve([]),
        });

    return { change, calls, toasts };
};

Deno.test("a follow the server turns into a request says it was sent", async () => {
    const { change, calls, toasts } = relating();

    const done = change("follow");
    const during = messagesOf(toasts);
    calls[0].resolve(relationship({ requested: true }));
    await done;

    assertEquals([during, messagesOf(toasts)], [[], ["info: Follow request sent to @bob."]]);
});

Deno.test("a choice made while one that excludes it runs claims nothing", async () => {
    const { change, calls, toasts } = relating();

    const first = change("follow");
    await change("unfollow");
    const second = messagesOf(toasts);
    calls[0].resolve(relationship({ following: true }));
    await first;

    assertEquals([calls.length, second], [1, []]);
    assertEquals(messagesOf(toasts), ["info: Following @bob."]);
});

Deno.test("a refused choice rejects and claims nothing", async () => {
    const { change, calls, toasts } = relating();

    const done = change("mute");
    calls[0].reject(new Error("no"));

    await assertRejects(() => done);
    assertEquals(messagesOf(toasts), []);
});

Deno.test("a mute sends how long it lasts and whether it hides notifications", async () => {
    const sent: unknown[][] = [];
    const store = new Store();
    store.addRelationship(relationship());
    const mute = (...args: unknown[]) => {
        sent.push(args);

        return Promise.resolve(relationship({ muting: true }));
    };
    const relationships = new RelationshipActions(store, { mute } as unknown as RelationshipApi);
    const toasts = new Toasts();

    await changeRelationship(
        "mute",
        { id: "2", handle: "@bob" },
        { relationships, store, toasts, listsOf: () => Promise.resolve([]) },
        { duration: 60, notifications: false },
    );

    assertEquals(sent, [["2", { duration: 60, notifications: false }]]);
    assertEquals(messagesOf(toasts), ["info: Muted @bob."]);
});

/** A menu's load and mute, with fetches and calls that stay open until the test settles them. */
const muting = (stored?: Relationship) => {
    const store = new Store();
    const toasts = new Toasts();
    const fetches: PromiseWithResolvers<Relationship[]>[] = [];
    const muted: string[] = [];
    if (stored !== undefined) store.addRelationship(stored);

    const load = relationshipLoad("2", store, {
        relationships: () => {
            const fetch = Promise.withResolvers<Relationship[]>();
            fetches.push(fetch);

            return fetch.promise;
        },
    });
    const actions = new RelationshipActions(
        store,
        {
            mute: (id: string) => {
                muted.push(id);

                return Promise.resolve(relationship({ muting: true }));
            },
        } as unknown as RelationshipApi,
    );
    const confirm = () =>
        confirmChoice(load, () => actions.mute("2"), { what: "mute @bob" }, toasts);

    return { load, confirm, fetches, muted, toasts };
};

Deno.test("confirming a mute waits for the relationship being loaded", async () => {
    const { load, confirm, fetches, muted } = muting();
    const opening = load();

    const confirmed = confirm();
    const before = [...muted];
    fetches[0].resolve([relationship()]);
    await Promise.all([opening, confirmed]);

    assertEquals([fetches.length, before, muted], [1, [], ["2"]]);
});

Deno.test("confirming a mute after the load failed fetches again", async () => {
    const { load, confirm, fetches, muted } = muting();
    const opening = load();
    fetches[0].reject(new Error("offline"));
    await assertRejects(() => opening);

    const confirmed = confirm();
    fetches[1].resolve([relationship()]);

    assertEquals([await confirmed, muted], [true, ["2"]]);
});

Deno.test("a relationship that can't be fetched fails the mute with its sentence", async () => {
    const { confirm, fetches, muted, toasts } = muting();

    const confirmed = confirm();
    fetches[0].reject(new Error("offline"));

    assertEquals([await confirmed, muted], [false, []]);
    assertEquals(messagesOf(toasts), ["error: Couldn't mute @bob."]);
});

Deno.test("confirming a mute with a known relationship fetches nothing", async () => {
    const { confirm, fetches, muted } = muting(relationship());

    await confirm();

    assertEquals([fetches.length, muted], [0, ["2"]]);
});

/** A server that does as told, with the relationship and the lock of the account `2`. */
const serving = (stored: Partial<Relationship> = {}, locked = false) => {
    const store = new Store();
    store.addAccount({ ...status().account, id: "2", locked });
    store.addRelationship(relationship(stored));
    const toasts = new Toasts();
    const calls: unknown[] = [];
    const lists: unknown[] = [];
    let server = relationship(stored);
    let refusing = false;
    const call =
        (name: string, patch: Partial<Relationship>) =>
        (_id: string, options?: unknown): Promise<Relationship> => {
            calls.push(options === undefined ? name : [name, options]);
            if (refusing) return Promise.reject(new Error("no"));
            server = { ...server, ...patch };

            return Promise.resolve(server);
        };
    const relationships = new RelationshipActions(store, {
        follow: call("follow", { following: true }),
        unfollow: call("unfollow", { following: false, requested: false }),
        mute: call("mute", { muting: true }),
        unmute: call("unmute", { muting: false }),
        block: call("block", { blocking: true, following: false, requested: false }),
        unblock: call("unblock", { blocking: false }),
    } as unknown as RelationshipApi);
    const change = (choice: RelationshipChoice) =>
        changeRelationship(choice, { id: "2", handle: "@bob" }, {
            relationships,
            store,
            toasts,
            listsOf: () => Promise.resolve(lists),
        });
    const press = async (): Promise<void> => {
        toasts.press(toasts.items[0].id);
        await settle();
    };
    const refuse = (on = true) => refusing = on;
    const shown = () => toasts.items.map(({ message, action }) => [message, action?.label]);

    return { store, toasts, relationships, calls, lists, change, press, refuse, shown };
};

const UNDONE: {
    choice: RelationshipChoice;
    before?: Partial<Relationship>;
    opposite: string;
    message: string;
}[] = [
    { choice: "follow", opposite: "unfollow", message: "Unfollowed @bob." },
    {
        choice: "unfollow",
        before: { following: true },
        opposite: "follow",
        message: "Following @bob.",
    },
    { choice: "mute", opposite: "unmute", message: "Unmuted @bob." },
    { choice: "block", opposite: "unblock", message: "Unblocked @bob." },
    { choice: "unblock", before: { blocking: true }, opposite: "block", message: "Blocked @bob." },
];

for (const { choice, before, opposite, message } of UNDONE) {
    Deno.test(`Undo of ${choice} makes ${opposite}, with nothing more to undo`, async () => {
        const { calls, change, press, shown, toasts } = serving(before);
        await change(choice);
        const offered = shown()[0][1];

        await press();

        assertEquals([offered, calls], ["Undo", [choice, opposite]]);
        assertEquals(shown(), [[message, undefined]]);
        messagesOf(toasts);
    });
}

const FINAL: {
    name: string;
    choice: RelationshipChoice;
    before: Partial<Relationship>;
    locked?: boolean;
}[] = [
    {
        name: "unfollowing a locked account",
        choice: "unfollow",
        before: { following: true },
        locked: true,
    },
    {
        name: "unfollowing an account with post notifications on",
        choice: "unfollow",
        before: { following: true, notifying: true },
    },
    {
        name: "unfollowing an account whose boosts are hidden",
        choice: "unfollow",
        before: { following: true, showing_reblogs: false },
    },
    { name: "withdrawing a follow request", choice: "unfollow", before: { requested: true } },
    { name: "blocking a followed account", choice: "block", before: { following: true } },
    { name: "blocking a follower", choice: "block", before: { followed_by: true } },
    { name: "blocking one who was asked", choice: "block", before: { requested: true } },
    { name: "blocking one who asked", choice: "block", before: { requested_by: true } },
    { name: "muting a muted account", choice: "mute", before: { muting: true } },
];

for (const { name, choice, before, locked } of FINAL) {
    Deno.test(`${name} offers no Undo`, async () => {
        const { change, shown, toasts } = serving(before, locked);

        await change(choice);

        assertEquals(shown().map(([, button]) => button), [undefined]);
        messagesOf(toasts);
    });
}

Deno.test("Undo of an unmute mutes for what was left of its time", async () => {
    using time = new FakeTime(0);
    const { calls, change, press, toasts } = serving({
        muting: true,
        muting_notifications: false,
        muting_expires_at: new Date(100_000).toISOString(),
    });
    await change("unmute");

    time.tick(4000);
    const pressed = press();
    await time.runMicrotasks();
    time.tick(0);
    await pressed;

    assertEquals(calls, ["unmute", ["mute", { notifications: false, duration: 96 }]]);
    messagesOf(toasts);
});

Deno.test("Undo of an unmute whose time has run out only takes the toast away", async () => {
    using time = new FakeTime(0);
    const { calls, change, toasts, shown } = serving({
        muting: true,
        muting_expires_at: new Date(5000).toISOString(),
    });
    await change("unmute");

    time.tick(6000);
    toasts.press(toasts.items[0].id);
    await time.runMicrotasks();

    assertEquals([calls, shown()], [["unmute"], []]);
});

Deno.test("Undo leaves alone what has been put back since", async () => {
    const { store, calls, change, press, shown } = serving();
    await change("follow");
    store.addRelationship(relationship({ following: false }));

    await press();

    assertEquals([calls, shown()], [["follow"], []]);
});

Deno.test("unfollowing an account in a list offers no Undo, as it leaves the list too", async () => {
    const { change, lists, shown, toasts } = serving({ following: true });
    lists.push({});

    await change("unfollow");

    assertEquals(shown(), [["Unfollowed @bob.", undefined]]);
    messagesOf(toasts);
});

Deno.test("Undo of an unblock doesn't end a follow made since", async () => {
    const { store, calls, change, press, shown } = serving({ blocking: true });
    await change("unblock");
    store.addRelationship(relationship({ following: true }));

    await press();

    assertEquals([calls, shown()], [["unblock"], []]);
});

Deno.test("Undo while a block runs fails, though the block already shows its result", async () => {
    const { calls, change, press, relationships, shown, toasts } = serving();
    await change("follow");
    const blocking = relationships.block("2");

    await Promise.all([press(), blocking]);

    assertEquals(shown(), [["Couldn't unfollow @bob.", "Retry"]]);
    assertEquals(calls, ["follow", "block"]);
    messagesOf(toasts);
});

Deno.test("a refused Undo says so, and its Retry makes it", async () => {
    const { calls, change, press, refuse, shown, toasts } = serving();
    await change("mute");
    refuse();
    await press();
    const failed = shown();
    refuse(false);

    await press();

    assertEquals(failed, [["Couldn't unmute @bob.", "Retry"]]);
    assertEquals(calls, ["mute", "unmute", "unmute"]);
    assertEquals(shown(), [["Unmuted @bob.", undefined]]);
    messagesOf(toasts);
});

Deno.test("a change that answers after the account has switched offers no Undo", async () => {
    const { change, shown, toasts } = serving();
    const done = change("follow");

    toasts.forgetTasks();
    await done;

    assertEquals(shown(), [["Following @bob.", undefined]]);
    messagesOf(toasts);
});
