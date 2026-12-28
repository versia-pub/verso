import { assertEquals, assertRejects } from "@std/assert";
import type { Account, Relationship } from "../api/mod.ts";
import { relationship, status } from "../api/testing.ts";
import { account } from "../../../../client-api/testing.ts";
import { RelationshipActions, type RelationshipApi } from "./relationship-actions.ts";
import { Store } from "./store.ts";

type Call = { method: string; args: unknown[]; done: PromiseWithResolvers<Relationship> };

/** An api whose calls stay open until the test settles them. */
const fakeApi = () => {
    const calls: Call[] = [];
    const call = (method: string) => (id: string, ...rest: unknown[]) => {
        const done = Promise.withResolvers<Relationship>();
        calls.push({ method, args: [id, ...rest], done });

        return done.promise;
    };
    const api = {
        follow: call("follow"),
        unfollow: call("unfollow"),
        mute: call("mute"),
        unmute: call("unmute"),
        block: call("block"),
        unblock: call("unblock"),
        note: call("note"),
    } as RelationshipApi;

    return { api, calls };
};

const setup = (
    stored: Partial<Relationship> = {},
    shown: Partial<Account> = { followers_count: 5 },
) => {
    const store = new Store();
    store.addAccount({ ...account, id: "2", ...shown });
    store.addRelationship(relationship(stored));
    const { api, calls } = fakeApi();

    return { store, calls, actions: new RelationshipActions(store, api) };
};

Deno.test("follow shows following and one more follower, and asks for it", () => {
    const { store, calls, actions } = setup();

    void actions.follow("2");

    assertEquals(store.relationship("2")?.following, true);
    assertEquals(store.account("2")?.followers_count, 6);
    assertEquals(calls.map(({ method, args }) => [method, args[0]]), [["follow", "2"]]);
});

Deno.test("follow of a locked account shows a request and no new follower", () => {
    const { store, actions } = setup({}, { locked: true, followers_count: 5 });

    void actions.follow("2");

    assertEquals(store.relationship("2")?.requested, true);
    assertEquals(store.relationship("2")?.following, false);
    assertEquals(store.account("2")?.followers_count, 5);
});

Deno.test("the reply to a follow is stored, and a request the server made instead fixes the count", async () => {
    const { store, calls, actions } = setup();

    const done = actions.follow("2");
    calls[0]?.done.resolve(relationship({ requested: true }));
    await done;

    assertEquals(store.relationship("2")?.requested, true);
    assertEquals(store.relationship("2")?.following, false);
    assertEquals(store.account("2")?.followers_count, 5);
});

Deno.test("a failed follow puts back the relationship and the count, and rethrows", async () => {
    const { store, calls, actions } = setup();

    const done = actions.follow("2");
    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done, Error, "offline");

    assertEquals(store.relationship("2"), relationship());
    assertEquals(store.account("2")?.followers_count, 5);
});

Deno.test("unfollow clears following and requested, and takes a follower off", async () => {
    const { store, calls, actions } = setup({ following: true, requested: true });

    const done = actions.unfollow("2");
    assertEquals(store.relationship("2")?.following, false);
    assertEquals(store.relationship("2")?.requested, false);
    assertEquals(store.account("2")?.followers_count, 4);
    calls[0]?.done.resolve(relationship());
    await done;

    assertEquals(calls[0]?.method, "unfollow");
    assertEquals(store.account("2")?.followers_count, 4);
});

Deno.test("a failed unfollow puts back both flags and the follower", async () => {
    const stored = { following: true, requested: true };
    const { store, calls, actions } = setup(stored);

    const done = actions.unfollow("2");
    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done);

    assertEquals(store.relationship("2"), relationship(stored));
    assertEquals(store.account("2")?.followers_count, 5);
});

Deno.test("an unfollow at 0 followers stays at 0, and a failure of it leaves 0", async () => {
    const { store, calls, actions } = setup({ following: true }, { followers_count: 0 });

    const done = actions.unfollow("2");
    assertEquals(store.account("2")?.followers_count, 0);
    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done);

    assertEquals(store.account("2")?.followers_count, 0);
});

Deno.test("an unfollow the server answers as still following brings the follower back", async () => {
    const { store, calls, actions } = setup({ following: true });

    const done = actions.unfollow("2");
    calls[0]?.done.resolve(relationship({ following: true }));
    await done;

    assertEquals(store.account("2")?.followers_count, 5);
});

Deno.test("follow works when the account itself isn't in the store", () => {
    const store = new Store();
    store.addRelationship(relationship());
    const { api } = fakeApi();

    void new RelationshipActions(store, api).follow("2");

    assertEquals(store.relationship("2")?.following, true);
});

const flags = [
    { name: "mute", on: "mute", off: "unmute", flag: "muting" },
    { name: "block", on: "block", off: "unblock", flag: "blocking" },
] as const;

for (const { name, on, off, flag } of flags) {
    Deno.test(`${on} shows ${flag}, stores the reply and asks for it`, async () => {
        const { store, calls, actions } = setup();

        const done = actions[on]("2");
        assertEquals(store.relationship("2")?.[flag], true);
        calls[0]?.done.resolve(relationship({ [flag]: true }));
        await done;

        assertEquals(calls[0]?.method, on);
        assertEquals(store.relationship("2")?.[flag], true);
    });

    Deno.test(`${off} shows no ${flag} and puts it back when the server refuses`, async () => {
        const { store, calls, actions } = setup({ [flag]: true });

        const done = actions[off]("2");
        assertEquals(store.relationship("2")?.[flag], false);
        calls[0]?.done.reject(new Error("offline"));
        await assertRejects(() => done);

        assertEquals(calls[0]?.method, off);
        assertEquals(store.relationship("2")?.[flag], true);
    });

    Deno.test(`a second ${name} call while one is pending does nothing and gives false`, async () => {
        const { calls, actions } = setup();

        const first = actions[on]("2");
        const second = await actions[off]("2");
        calls[0]?.done.resolve(relationship());

        assertEquals([await first, second, calls.length], [true, false, 1]);
    });
}

Deno.test("mute passes its options on", () => {
    const { calls, actions } = setup();

    void actions.mute("2", { duration: 60 });

    assertEquals(calls[0]?.args, ["2", { duration: 60 }]);
});

Deno.test("block ends a follow and takes the follower off, and a failure restores both", async () => {
    const { store, calls, actions } = setup({ following: true, requested: true });

    const done = actions.block("2");
    assertEquals(store.relationship("2")?.following, false);
    assertEquals(store.relationship("2")?.requested, false);
    assertEquals(store.account("2")?.followers_count, 4);
    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done);

    assertEquals(store.relationship("2")?.following, true);
    assertEquals(store.relationship("2")?.requested, true);
    assertEquals(store.account("2")?.followers_count, 5);
});

Deno.test("note shows the comment, stores the reply, and puts the old one back on failure", async () => {
    const { store, calls, actions } = setup({ note: "old" });

    const first = actions.note("2", "new");
    assertEquals(store.relationship("2")?.note, "new");
    calls[0]?.done.resolve(relationship({ note: "new" }));
    await first;
    const second = actions.note("2", "newer");
    calls[1]?.done.reject(new Error("offline"));
    await assertRejects(() => second);

    assertEquals(calls.map(({ args }) => args), [["2", "new"], ["2", "newer"]]);
    assertEquals(store.relationship("2")?.note, "new");
});

Deno.test("follow and unfollow share one in-flight slot, but other kinds and accounts don't", () => {
    const { store, calls, actions } = setup();
    store.addRelationship(relationship({ id: "3" }));

    void actions.follow("2");
    void actions.unfollow("2");
    void actions.mute("2");
    void actions.follow("3");

    assertEquals(calls.map(({ method, args }) => [method, args[0]]), [
        ["follow", "2"],
        ["mute", "2"],
        ["follow", "3"],
    ]);
});

Deno.test("the call can be made again once the last one has settled", async () => {
    const { calls, actions } = setup();

    const first = actions.mute("2");
    calls[0]?.done.resolve(relationship({ muting: true }));
    await first;
    void actions.unmute("2");

    assertEquals(calls.length, 2);
});

Deno.test("a change to a relationship that isn't in the store throws", async () => {
    const { actions } = setup();

    await assertRejects(() => actions.follow("9"), Error, "9");
});

Deno.test("a mute reply can't drop the optimistic state of a follow still pending", async () => {
    const { store, calls, actions } = setup();

    void actions.follow("2");
    const done = actions.mute("2");
    calls[1]?.done.resolve(relationship({ muting: true }));
    await done;

    assertEquals(store.relationship("2")?.muting, true);
    assertEquals(store.relationship("2")?.following, true);
});

Deno.test("a block while a follow is in flight is ignored", () => {
    const { store, calls, actions } = setup();

    void actions.follow("2");
    void actions.block("2");

    assertEquals(calls.length, 1);
    assertEquals(store.relationship("2")?.blocking, false);
});

Deno.test("a block of an account the viewer doesn't follow leaves the count", async () => {
    const { store, calls, actions } = setup();

    const done = actions.block("2");
    assertEquals(store.account("2")?.followers_count, 5);
    calls[0]?.done.resolve(relationship({ blocking: true }));
    await done;

    assertEquals(store.account("2")?.followers_count, 5);
});

Deno.test("a block the server answers as still following brings the follower back", async () => {
    const { store, calls, actions } = setup({ following: true });

    const done = actions.block("2");
    assertEquals(store.account("2")?.followers_count, 4);
    calls[0]?.done.resolve(relationship({ blocking: true, following: true }));
    await done;

    assertEquals(store.account("2")?.followers_count, 5);
});

Deno.test("a mute reply stores the fields the mute owns", async () => {
    const { store, calls, actions } = setup();

    const done = actions.mute("2");
    calls[0]?.done.resolve(relationship({ muting: true, muting_notifications: true }));
    await done;

    assertEquals(store.relationship("2")?.muting_notifications, true);
});

Deno.test("a block reply keeps the muting, note and reblogs the block doesn't own", async () => {
    const { store, calls, actions } = setup({ muting: false, note: "mine", showing_reblogs: true });

    const done = actions.block("2");
    calls[0]?.done.resolve(
        relationship({ blocking: true, muting: true, note: "x", showing_reblogs: false }),
    );
    await done;

    assertEquals(store.relationship("2")?.blocking, true);
    assertEquals(store.relationship("2")?.muting, false);
    assertEquals(store.relationship("2")?.note, "mine");
    assertEquals(store.relationship("2")?.showing_reblogs, true);
});

Deno.test("an unblock reply keeps the muting, note and reblogs the unblock doesn't own", async () => {
    const { store, calls, actions } = setup({
        blocking: true,
        muting: false,
        note: "mine",
        showing_reblogs: true,
    });

    const done = actions.unblock("2");
    calls[0]?.done.resolve(
        relationship({ blocking: false, muting: true, note: "x", showing_reblogs: false }),
    );
    await done;

    assertEquals(store.relationship("2")?.blocking, false);
    assertEquals(store.relationship("2")?.muting, false);
    assertEquals(store.relationship("2")?.note, "mine");
    assertEquals(store.relationship("2")?.showing_reblogs, true);
});

Deno.test("a note reply stores the note the server kept, not the one sent", async () => {
    const { store, calls, actions } = setup({ note: "old" });

    const done = actions.note("2", "  padded  ");
    calls[0]?.done.resolve(relationship({ note: "padded" }));
    await done;

    assertEquals(store.relationship("2")?.note, "padded");
});

Deno.test("an unblock of a followed account keeps the follower count while it is pending", async () => {
    const { store, calls, actions } = setup({ following: true });

    const done = actions.unblock("2");
    assertEquals(store.account("2")?.followers_count, 5);
    calls[0]?.done.resolve(relationship({ following: true }));
    await done;

    assertEquals(store.account("2")?.followers_count, 5);
});

/** `setup` with a home feed that holds a post of the account "2". */
const withPost = async () => {
    const made = setup();
    const author = { ...account, id: "2" };
    const home = made.store.feed(
        "home",
        () => Promise.resolve([status({ id: "10", account: author })]),
    );
    await home.loadNewest();

    return { ...made, home };
};

for (const action of ["mute", "block"] as const) {
    Deno.test(`${action} hides the account's posts once the server answers, not before`, async () => {
        const { calls, actions, home } = await withPost();

        const done = actions[action]("2");
        assertEquals(home.ids, ["10"]);
        calls[0]?.done.resolve(relationship());
        await done;

        assertEquals(home.ids, []);
    });

    Deno.test(`a failed ${action} hides nothing`, async () => {
        const { calls, actions, home } = await withPost();

        const done = actions[action]("2");
        calls[0]?.done.reject(new Error("offline"));
        await assertRejects(() => done);

        assertEquals(home.ids, ["10"]);
    });

    Deno.test(`a ${action} ignored while one is pending hides nothing by itself`, async () => {
        const { calls, actions, home } = await withPost();

        void actions[action]("2");
        await actions[action]("2");

        assertEquals(calls.length, 1);
        assertEquals(home.ids, ["10"]);
    });
}

for (const [hide, show] of [["mute", "unmute"], ["block", "unblock"]] as const) {
    Deno.test(`${show} puts back what ${hide} hid, unless something else hides it`, async () => {
        for (const [left, ids] of [[{}, ["10"]], [{ muting: true, blocking: true }, []]] as const) {
            const { calls, actions, home, store } = await withPost();
            const hidden = actions[hide]("2");
            calls[0]?.done.resolve(relationship());
            await hidden;
            store.addRelationship(relationship(left));

            const shown = actions[show]("2");
            const during = home.ids;
            calls[1]?.done.resolve(relationship());
            await shown;

            assertEquals([during, home.ids], [[], ids]);
        }
    });
}

Deno.test("an unblock doesn't bring back the posts of an account that the block unfollowed", async () => {
    const { calls, actions, home, store } = await withPost();
    store.addRelationship(relationship({ following: true }));
    const blocked = actions.block("2");
    calls[0]?.done.resolve(relationship({ blocking: true }));
    await blocked;

    const unblocked = actions.unblock("2");
    calls[1]?.done.resolve(relationship());
    await unblocked;

    assertEquals(home.ids, []);
});
