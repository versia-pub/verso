import { assertEquals, assertRejects, assertStrictEquals } from "@std/assert";
import type { Status, StatusReaction } from "../api/mod.ts";
import { status } from "../api/testing.ts";
import { statusKey } from "./keys.ts";
import {
    ReactionActions,
    type ReactionApi,
    type ReactionEmoji,
    withMine,
} from "./reaction-actions.ts";
import { Store } from "./store.ts";

type Call = { method: string; id: string; name: string; done: PromiseWithResolvers<Status> };

/** An api whose calls stay open until the test settles them. */
const fakeApi = () => {
    const calls: Call[] = [];
    const call = (method: string, id: string, name: string): Promise<Status> => {
        const done = Promise.withResolvers<Status>();
        calls.push({ method, id, name, done });

        return done.promise;
    };
    const api: ReactionApi = {
        react: (id, name) => call("react", id, name),
        unreact: (id, name) => call("unreact", id, name),
    };

    return { api, calls };
};

const reaction = (name: string, fields: Partial<StatusReaction> = {}): StatusReaction => ({
    name,
    count: 1,
    remote: false,
    me: false,
    ...fields,
});

const mine = (name: string, fields: Partial<StatusReaction> = {}): StatusReaction =>
    reaction(name, { me: true, ...fields });

const reacted = (...reactions: StatusReaction[]): Status => status({ reactions });

const setup = (stored: Status = status()) => {
    const store = new Store();
    store.addStatus(stored);
    const { api, calls } = fakeApi();
    const shown = (): readonly StatusReaction[] | undefined => store.status(stored.id)?.reactions;

    return { store, calls, shown, id: stored.id, reactions: new ReactionActions(store, api) };
};

const thumb: ReactionEmoji = { name: "👍" };
const party: ReactionEmoji = { name: "🎉" };
const blob: ReactionEmoji = {
    name: "blob",
    url: "https://a.example/blob.gif",
    static_url: "https://a.example/blob.png",
};
const remoteBlob = reaction("blob@b.example", {
    remote: true,
    url: "https://b.example/blob.png",
    static_url: "https://b.example/blob.png",
});

for (const name of ["👍", "👩🏽‍🚀", "❤️"]) {
    Deno.test(`reacting with ${name} shows it at once and asks by its name`, async () => {
        const { calls, shown, id, reactions } = setup();

        const done = reactions.set(id, { name }, true);

        assertEquals(shown(), [mine(name)]);
        assertEquals(calls.map(({ method, id, name }) => [method, id, name]), [[
            "react",
            id,
            name,
        ]]);

        calls[0]?.done.resolve(reacted(mine(name)));
        await done;
    });

    Deno.test(`taking back ${name} shows at once and asks by its name`, async () => {
        const { calls, shown, id, reactions } = setup(reacted(mine(name)));

        const done = reactions.set(id, { name }, false);

        assertEquals(shown(), []);
        assertEquals([calls[0]?.method, calls[0]?.name], ["unreact", name]);

        calls[0]?.done.resolve(status());
        await done;
    });
}

Deno.test("a custom emoji's new reaction has its pictures", () => {
    const { reactions } = withMine(status(), blob, true);

    assertEquals(reactions, [mine("blob", { url: blob.url, static_url: blob.static_url })]);
});

Deno.test("a Unicode emoji's new reaction has no picture keys", () => {
    const { reactions } = withMine(status(), thumb, true);

    assertEquals(Object.keys(reactions[0] ?? {}), ["name", "count", "remote", "me"]);
});

Deno.test("a remote emoji with the same shortcode is left alone", () => {
    const { reactions } = withMine(reacted(remoteBlob), blob, true);

    assertEquals(reactions, [
        remoteBlob,
        mine("blob", { url: blob.url, static_url: blob.static_url }),
    ]);
});

for (const me of [false, undefined]) {
    Deno.test(`reacting where others have, with me ${me}, adds to the count`, () => {
        const { reactions } = withMine(reacted(reaction("👍", { count: 2, me })), thumb, true);

        assertEquals(reactions, [mine("👍", { count: 3 })]);
    });
}

Deno.test("taking back a reaction others made keeps theirs", () => {
    const { reactions } = withMine(reacted(mine("👍", { count: 3 })), thumb, false);

    assertEquals(reactions, [reaction("👍", { count: 2 })]);
});

const unchanged = [
    { name: "adding one already made", stored: reacted(mine("👍")), on: true },
    { name: "taking back one not made", stored: reacted(reaction("👍")), on: false },
    { name: "taking back one with me unknown", stored: reacted(reaction("👍", { me: undefined })) },
    { name: "taking back one nobody made", stored: status() },
];

for (const { name, stored, on = false } of unchanged) {
    Deno.test(`${name} leaves the status as it is`, () => {
        assertStrictEquals(withMine(stored, thumb, on), stored);
    });
}

for (const [at, names] of [[0, "👍 🎉"], [1, "🎉 👍"], [5, "🎉 👍"]] as const) {
    Deno.test(`a new reaction put at ${at} of 1 is ordered ${names}`, () => {
        const { reactions } = withMine(reacted(reaction("🎉")), thumb, true, at);

        assertEquals(reactions.map(({ name }) => name).join(" "), names);
    });
}

for (const on of [true, false]) {
    Deno.test(`setting a reaction that is already ${on ? "on" : "off"} asks nothing`, async () => {
        const { calls, id, reactions } = setup(reacted(reaction("👍", { me: on })));

        await reactions.set(id, thumb, on);

        assertEquals(calls, []);
    });
}

Deno.test("the reply's reaction takes the place of the shown one", async () => {
    const { calls, shown, id, reactions } = setup(reacted(reaction("👍"), reaction("🎉")));

    const done = reactions.set(id, thumb, true);
    calls[0]?.done.resolve(reacted(mine("👍", { count: 7 }), reaction("🎉", { count: 4 })));
    await done;

    assertEquals(shown(), [mine("👍", { count: 7 }), reaction("🎉")]);
});

Deno.test("a reply lacking the emoji removes it", async () => {
    const { calls, shown, id, reactions } = setup(reacted(reaction("🎉")));

    const done = reactions.set(id, thumb, true);
    calls[0]?.done.resolve(reacted(reaction("🎉")));
    await done;

    assertEquals(shown(), [reaction("🎉")]);
});

Deno.test("the reply changes nothing else about the status", async () => {
    const { store, calls, id, reactions } = setup(status({ favourites_count: 1 }));

    const done = reactions.set(id, thumb, true);
    store.addStatus(status({ favourites_count: 5, reactions: [mine("👍")] }));
    calls[0]?.done.resolve(status({ favourites_count: 1, reactions: [mine("👍")] }));
    await done;

    assertEquals(store.status(id)?.favourites_count, 5);
});

Deno.test("a reaction lost to an older copy of the status is added from the reply", async () => {
    const { store, calls, shown, id, reactions } = setup(reacted(reaction("🎉")));

    const done = reactions.set(id, thumb, true);
    store.addStatus(status({ favourited: true, reactions: [reaction("🎉")] }));
    calls[0]?.done.resolve(reacted(reaction("🎉"), mine("👍")));
    await done;

    assertEquals(shown(), [reaction("🎉"), mine("👍")]);
    assertEquals(store.status(id)?.favourited, true);
});

for (const order of [[0, 1], [1, 0]]) {
    Deno.test(`two emoji answered in order ${order.join(", ")} are both kept`, async () => {
        const { calls, shown, id, reactions } = setup();
        const replies = [reacted(mine("👍")), reacted(mine("🎉"))];

        const done = [reactions.set(id, thumb, true), reactions.set(id, party, true)];
        for (const index of order) calls[index]?.done.resolve(replies[index] ?? status());
        await Promise.all(done);

        assertEquals(shown(), [mine("👍"), mine("🎉")]);
    });
}

Deno.test("the same emoji pressed again while being made asks once", async () => {
    const { calls, shown, id, reactions } = setup();

    const first = reactions.set(id, thumb, true);
    await reactions.set(id, thumb, false);

    assertEquals(calls.length, 1);
    assertEquals(shown(), [mine("👍")]);

    calls[0]?.done.resolve(reacted(mine("👍")));
    await first;
});

Deno.test("the same emoji on different statuses is asked for both", async () => {
    const { store, calls, id, reactions } = setup();
    store.addStatus(status({ id: "other" }));

    const done = [reactions.set(id, thumb, true), reactions.set("other", thumb, true)];

    assertEquals(calls.map(({ id }) => id), [id, "other"]);

    for (const call of calls) call.done.resolve(status({ id: call.id, reactions: [mine("👍")] }));
    await Promise.all(done);
});

Deno.test("the reaction is seen through a boost, whose listeners are told", async () => {
    const boosted = status({ id: "boosted" });
    const { store, calls, reactions } = setup(status({ id: "boost", reblog: boosted }));
    let told = 0;
    store.listen(statusKey("boost"), () => told++);

    const done = reactions.set("boosted", thumb, true);

    assertEquals(store.status("boost")?.reblog?.reactions, [mine("👍")]);
    assertEquals(told, 1);

    calls[0]?.done.resolve(status({ id: "boosted", reactions: [mine("👍")] }));
    await done;
});

const failed = [
    { name: "adding the first reaction", before: [], on: true },
    { name: "adding to others'", before: [reaction("👍", { count: 2 })], on: true },
    { name: "taking back the only one", before: [mine("👍")], on: false },
    { name: "taking back one of three", before: [mine("👍", { count: 3 })], on: false },
];

for (const { name, before, on } of failed) {
    Deno.test(`a failure ${name} puts it back and rejects with the server's error`, async () => {
        const { calls, shown, id, reactions } = setup(reacted(...before));
        const failure = new Error("Refused");

        const done = reactions.set(id, thumb, on);
        calls[0]?.done.reject(failure);

        assertStrictEquals(await assertRejects(() => done), failure);
        assertEquals(shown(), before);
    });
}

Deno.test("a reaction that couldn't be taken back returns to its place", async () => {
    const before = [mine("👍"), reaction("🎉"), reaction("👀")];
    const { calls, shown, id, reactions } = setup(reacted(...before));

    const done = reactions.set(id, thumb, false);
    calls[0]?.done.reject(new Error("no"));
    await assertRejects(() => done);

    assertEquals(shown(), before);
});

Deno.test("a custom emoji that couldn't be taken back by its name keeps its pictures", async () => {
    const before = [mine("blob", { url: blob.url, static_url: blob.static_url })];
    const { calls, shown, id, reactions } = setup(reacted(...before));

    const done = reactions.set(id, { name: "blob" }, false);
    calls[0]?.done.reject(new Error("no"));
    await assertRejects(() => done);

    assertEquals(shown(), before);
});

Deno.test("a reaction whose place is gone returns at the end", async () => {
    const { store, calls, shown, id, reactions } = setup(
        reacted(reaction("🎉"), reaction("👀"), mine("👍")),
    );

    const done = reactions.set(id, thumb, false);
    store.addStatus(status());
    calls[0]?.done.reject(new Error("no"));
    await assertRejects(() => done);

    assertEquals(shown(), [mine("👍")]);
});

Deno.test("a failure leaves another emoji still being made", async () => {
    const { calls, shown, id, reactions } = setup();

    const refused = reactions.set(id, thumb, true);
    const other = reactions.set(id, party, true);
    calls[0]?.done.reject(new Error("no"));
    await assertRejects(() => refused);

    assertEquals(shown(), [mine("🎉")]);

    calls[1]?.done.resolve(reacted(mine("🎉")));
    await other;
});

Deno.test("a failure after the reaction is already back changes nothing", async () => {
    const { store, calls, shown, id, reactions } = setup(reacted(mine("👍", { count: 2 })));

    const done = reactions.set(id, thumb, false);
    store.addStatus(reacted(mine("👍", { count: 2 })));
    calls[0]?.done.reject(new Error("no"));
    await assertRejects(() => done);

    assertEquals(shown(), [mine("👍", { count: 2 })]);
});

Deno.test("a reply for a status removed meanwhile doesn't bring it back", async () => {
    const { store, calls, id, reactions } = setup();

    const done = reactions.set(id, thumb, true);
    store.removeStatus(id);
    calls[0]?.done.resolve(reacted(mine("👍")));
    await done;

    assertEquals(store.status(id), undefined);
});

Deno.test("a failure for a status removed meanwhile rejects and doesn't bring it back", async () => {
    const { store, calls, id, reactions } = setup();

    const done = reactions.set(id, thumb, true);
    store.removeStatus(id);
    calls[0]?.done.reject(new Error("no"));

    await assertRejects(() => done, Error, "no");
    assertEquals(store.status(id), undefined);
});

Deno.test("reacting to a status that isn't stored rejects and asks nothing", async () => {
    const { calls, reactions } = setup();

    await assertRejects(() => reactions.set("unknown", thumb, true), Error, "isn't in the store");
    assertEquals(calls, []);
});

for (const ending of ["success", "failure"]) {
    Deno.test(`an emoji can be set again after a ${ending}`, async () => {
        const { calls, id, reactions } = setup();
        const first = reactions.set(id, thumb, true);
        if (ending === "success") calls[0]?.done.resolve(reacted(mine("👍")));
        else calls[0]?.done.reject(new Error("no"));
        await first.catch(() => {});

        const second = reactions.set(id, thumb, ending !== "success");

        assertEquals(calls.length, 2);

        calls[1]?.done.resolve(status());
        await second;
    });
}
