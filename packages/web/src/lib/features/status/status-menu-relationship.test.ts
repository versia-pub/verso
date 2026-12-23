import { assertEquals, assertRejects } from "@std/assert";
import type { Relationship } from "../../api/mod.ts";
import { relationship } from "../../api/testing.ts";
import { RelationshipActions, type RelationshipApi } from "../../store/relationship-actions.ts";
import { Store } from "../../store/store.ts";
import { Toasts } from "../../ui/toasts.ts";
import {
    changeRelationship,
    confirmChoice,
    loadForMenu,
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
        changeRelationship(choice, { id: "2", handle: "@bob" }, { relationships, store, toasts });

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
        { relationships, store, toasts },
        { duration: 60, notifications: false },
    );

    assertEquals(sent, [["2", { duration: 60, notifications: false }]]);
    assertEquals(messagesOf(toasts), ["info: Muted @bob."]);
});

Deno.test("a relationship that can't be loaded for the menu says so", async () => {
    const toasts = new Toasts();

    const loaded = await loadForMenu(() => Promise.resolve(), "@bob", toasts);
    const quiet = messagesOf(toasts);
    const failed = await loadForMenu(() => Promise.reject(new Error("offline")), "@bob", toasts);

    assertEquals([loaded, quiet, failed], [true, [], false]);
    assertEquals(messagesOf(toasts), [
        "error: Couldn't load your relationship with @bob. Try again.",
    ]);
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
        confirmChoice(load, () => actions.mute("2"), "Couldn't mute @bob. Try again.", toasts);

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

Deno.test("a relationship that can't be fetched fails the mute with its error", async () => {
    const { confirm, fetches, muted, toasts } = muting();

    const confirmed = confirm();
    fetches[0].reject(new Error("offline"));

    assertEquals([await confirmed, muted], [false, []]);
    assertEquals(messagesOf(toasts), ["error: Couldn't mute @bob. Try again."]);
});

Deno.test("confirming a mute with a known relationship fetches nothing", async () => {
    const { confirm, fetches, muted } = muting(relationship());

    await confirm();

    assertEquals([fetches.length, muted], [0, ["2"]]);
});
