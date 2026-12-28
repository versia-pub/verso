import { assertEquals, assertRejects } from "@std/assert";
import { ApiError, type Status } from "../api/mod.ts";
import { status } from "../api/testing.ts";
import { type ActionApi, actionTarget, type StatusAction, StatusActions } from "./actions.ts";
import { Store } from "./store.ts";

type Call = { method: string; id: string; done: PromiseWithResolvers<Status> };

/** An api whose calls stay open until the test settles them. */
const fakeApi = () => {
    const calls: Call[] = [];
    const deletions: unknown[] = [];
    const call = (method: string) => (id: string): Promise<Status> => {
        const done = Promise.withResolvers<Status>();
        calls.push({ method, id, done });

        return done.promise;
    };
    const api: ActionApi = {
        favourite: call("favourite"),
        unfavourite: call("unfavourite"),
        reblog: call("reblog"),
        unreblog: call("unreblog"),
        bookmark: call("bookmark"),
        unbookmark: call("unbookmark"),
        mute: call("mute"),
        unmute: call("unmute"),
        pin: call("pin"),
        unpin: call("unpin"),
        delete: (id, options) => {
            deletions.push(options);

            return call("delete")(id);
        },
    };

    return { api, calls, deletions };
};

const setup = (stored: Status = status()) => {
    const store = new Store();
    store.addStatus(stored);
    const { api, calls, deletions } = fakeApi();

    return { store, calls, deletions, actions: new StatusActions(store, api) };
};

const cases: {
    action: StatusAction;
    flag: "favourited" | "reblogged" | "bookmarked";
    count?: "favourites_count" | "reblogs_count";
    on: string;
    off: string;
}[] = [
    {
        action: "favourite",
        flag: "favourited",
        count: "favourites_count",
        on: "favourite",
        off: "unfavourite",
    },
    { action: "boost", flag: "reblogged", count: "reblogs_count", on: "reblog", off: "unreblog" },
    { action: "bookmark", flag: "bookmarked", on: "bookmark", off: "unbookmark" },
];

for (const { action, flag, count, on, off } of cases) {
    Deno.test(`${action} shows the change before the server answers, and asks for it`, () => {
        const { store, calls, actions } = setup(
            status({ [flag]: false, ...(count && { [count]: 4 }) }),
        );

        void actions.set("10", action, true).catch(() => {});

        const shown = store.status("10");
        assertEquals(shown?.[flag], true);
        if (count !== undefined) assertEquals(shown?.[count], 5);
        assertEquals(calls.map(({ method, id }) => [method, id]), [[on, "10"]]);
    });

    Deno.test(`un${action} shows the change before the server answers, and asks for it`, () => {
        const { store, calls, actions } = setup(
            status({ [flag]: true, ...(count && { [count]: 4 }) }),
        );

        void actions.set("10", action, false).catch(() => {});

        const shown = store.status("10");
        assertEquals(shown?.[flag], false);
        if (count !== undefined) assertEquals(shown?.[count], 3);
        assertEquals(calls.map(({ method, id }) => [method, id]), [[off, "10"]]);
    });

    Deno.test(`a failed ${action} is put back, and its error is thrown`, async () => {
        const stored = status({ [flag]: false, ...(count && { [count]: 4 }) });
        const { store, calls, actions } = setup(stored);
        const failure = new Error("offline");

        const done = actions.set("10", action, true);
        calls[0]?.done.reject(failure);

        assertEquals(await assertRejects(() => done), failure);
        assertEquals(store.status("10"), stored);
    });

    Deno.test(`a failed un${action} is put back`, async () => {
        const stored = status({ [flag]: true, ...(count && { [count]: 4 }) });
        const { store, calls, actions } = setup(stored);

        const done = actions.set("10", action, false);
        calls[0]?.done.reject(new Error("offline"));

        await assertRejects(() => done, Error, "offline");
        assertEquals(store.status("10"), stored);
    });

    Deno.test(`a ${action} is not repeated while it is being made, and can be after`, async () => {
        const { calls, actions } = setup(status({ [flag]: false }));

        const first = actions.set("10", action, true);
        await actions.set("10", action, false);
        assertEquals(calls.length, 1);

        calls[0]?.done.reject(new Error("offline"));
        await assertRejects(() => first);
        const second = actions.set("10", action, true);
        assertEquals(calls.length, 2);

        calls[1]?.done.resolve(status({ [flag]: true }));
        await second;
        void actions.set("10", action, false).catch(() => {});
        assertEquals(calls.length, 3);
    });
}

Deno.test("the server's answer is stored", async () => {
    const { store, calls, actions } = setup(status({ favourites_count: 4 }));

    const done = actions.set("10", "favourite", true);
    calls[0]?.done.resolve(status({ favourited: true, favourites_count: 9 }));
    await done;

    assertEquals(store.status("10")?.favourited, true);
    assertEquals(store.status("10")?.favourites_count, 9);
});

Deno.test("a boost's answer, which wraps the status, stores both", async () => {
    const { store, calls, actions } = setup(status({ reblogs_count: 1 }));

    const done = actions.set("10", "boost", true);
    const shown = status({ reblogged: true, reblogs_count: 2 });
    calls[0]?.done.resolve(status({ id: "11", reblog: shown }));
    await done;

    assertEquals(store.status("10"), shown);
    assertEquals(store.status("11")?.reblog, shown);
});

Deno.test("a failure puts back its own change on top of what arrived meanwhile", async () => {
    const { store, calls, actions } = setup(status({ favourited: false, favourites_count: 4 }));

    const done = actions.set("10", "favourite", true);
    store.addStatus(status({ favourited: true, favourites_count: 7, replies_count: 2 }));
    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done);

    const shown = store.status("10");
    assertEquals(shown?.favourited, false);
    assertEquals(shown?.favourites_count, 6);
    assertEquals(shown?.replies_count, 2);
});

Deno.test("an undo of a count at 0 shows 0, and a failure of it leaves 0", async () => {
    const { store, calls, actions } = setup(status({ favourited: true, favourites_count: 0 }));

    const done = actions.set("10", "favourite", false);
    assertEquals(store.status("10")?.favourites_count, 0);
    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done);

    assertEquals(store.status("10")?.favourites_count, 0);
    assertEquals(store.status("10")?.favourited, true);
});

Deno.test("a count that fell to 0 meanwhile stays at 0 when a failed boost is put back", async () => {
    const { store, calls, actions } = setup(status({ reblogged: false, reblogs_count: 1 }));

    const done = actions.set("10", "boost", true);
    store.addStatus(status({ reblogged: true, reblogs_count: 0 }));
    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done);

    assertEquals(store.status("10")?.reblogs_count, 0);
});

Deno.test("another action on the same status, or the same one on another, is not blocked", () => {
    const { store, calls, actions } = setup(status());
    store.addStatus(status({ id: "11" }));

    void actions.set("10", "favourite", true).catch(() => {});
    void actions.set("10", "boost", true).catch(() => {});
    void actions.set("11", "favourite", true).catch(() => {});

    assertEquals(calls.map(({ method, id }) => [method, id]), [
        ["favourite", "10"],
        ["reblog", "10"],
        ["favourite", "11"],
    ]);
});

Deno.test("a boost that holds the status shows the change, and tells its listeners", async () => {
    const store = new Store();
    store.addStatus(
        status({ id: "11", reblog: status({ favourited: false, favourites_count: 1 }) }),
    );
    const { api, calls } = fakeApi();
    const actions = new StatusActions(store, api);
    let heard = 0;
    store.listen("status:11", () => heard++);

    const done = actions.set("10", "favourite", true);

    assertEquals(store.status("11")?.reblog?.favourited, true);
    assertEquals(store.status("11")?.reblog?.favourites_count, 2);
    assertEquals(heard, 1);

    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done);

    assertEquals(store.status("11")?.reblog?.favourited, false);
    assertEquals(heard, 2);
});

Deno.test("setting an action on a status that isn't stored does nothing", async () => {
    const { calls, actions } = setup();

    await actions.set("99", "favourite", true);

    assertEquals(calls.length, 0);
});

Deno.test("setting what an action already is asks nothing and moves no count", async () => {
    const stored = status({ favourited: true, favourites_count: 4, reblogged: false });
    const { store, calls, actions } = setup(stored);

    await actions.set("10", "favourite", true);
    await actions.set("10", "boost", false);

    assertEquals(calls, []);
    assertEquals(store.status("10"), stored);
});

Deno.test("a status removed during the request is not brought back by a failure", async () => {
    const { store, calls, actions } = setup();

    const done = actions.set("10", "bookmark", true);
    store.removeStatus("10");
    calls[0]?.done.reject(new Error("offline"));
    await assertRejects(() => done);

    assertEquals(store.status("10"), undefined);
});

Deno.test("a reply for a status removed meanwhile is not stored", async () => {
    const { store, calls, actions } = setup();

    const done = actions.set("10", "favourite", true);
    store.removeStatus("10");
    calls[0]?.done.resolve(status({ favourited: true, favourites_count: 1 }));
    await done;

    assertEquals(store.status("10"), undefined);
});

Deno.test("a boost's reply for a status removed meanwhile is not stored, nor its wrapper", async () => {
    const { store, calls, actions } = setup();

    const done = actions.set("10", "boost", true);
    store.removeStatus("10");
    calls[0]?.done.resolve(status({ id: "11", reblog: status({ reblogged: true }) }));
    await done;

    assertEquals(store.status("10"), undefined);
    assertEquals(store.status("11"), undefined);
});

Deno.test("an action is made on the status a boost shows, and on a status itself", () => {
    const shown = status({ id: "10", reblogged: true, favourited: false });

    assertEquals(actionTarget(status({ id: "11", reblog: shown }), "boost"), {
        id: "10",
        wasOn: true,
    });
    assertEquals(actionTarget(status({ id: "11", reblog: shown }), "favourite"), {
        id: "10",
        wasOn: false,
    });
    assertEquals(actionTarget(status({ id: "12", bookmarked: true }), "bookmark"), {
        id: "12",
        wasOn: true,
    });
    assertEquals(actionTarget(status({ id: "12" }), "bookmark"), { id: "12", wasOn: false });
});

const refusal = (code: number) => new ApiError(code, "Refused", undefined, undefined);

Deno.test("delete asks for the media too, and removes the status only once the server answers", async () => {
    const { store, calls, deletions, actions } = setup();
    store.addStatus(status({ id: "11", reblog: status() }));

    const done = actions.delete("10");

    assertEquals(calls.map(({ method, id }) => [method, id]), [["delete", "10"]]);
    assertEquals(deletions, [{ deleteMedia: true }]);
    assertEquals(store.status("10")?.id, "10");
    assertEquals(store.status("11")?.id, "11");

    calls[0]?.done.resolve(status());

    assertEquals(await done, true);
    assertEquals(store.status("10"), undefined);
    assertEquals(store.status("11"), undefined);
});

Deno.test("deleting a status the server no longer has removes it", async () => {
    const { store, calls, actions } = setup();

    const done = actions.delete("10");
    calls[0]?.done.reject(refusal(404));

    assertEquals(await done, true);
    assertEquals(store.status("10"), undefined);
});

Deno.test("a delete that keeps the media doesn't ask for it, and is the same delete", async () => {
    const { calls, deletions, actions } = setup();

    const done = actions.delete("10", { keepMedia: true });
    const again = await actions.delete("10");
    calls[0].done.resolve(status());
    await done;

    assertEquals([deletions, again], [[{}], false]);
});

Deno.test("a failed delete keeps the status, rethrows and can be tried again", async () => {
    const { store, calls, actions } = setup();

    const done = actions.delete("10");
    calls[0]?.done.reject(refusal(500));
    await assertRejects(() => done, ApiError);

    assertEquals(store.status("10")?.id, "10");
    void actions.delete("10");
    assertEquals(calls.length, 2);
});

Deno.test("a delete that never reached the server keeps the status", async () => {
    const { store, calls, actions } = setup();

    const done = actions.delete("10");
    calls[0]?.done.reject(new TypeError("offline"));
    await assertRejects(() => done, TypeError);

    assertEquals(store.status("10")?.id, "10");
});

Deno.test("a second delete of a status being deleted asks nothing", async () => {
    const { store, calls, actions } = setup();

    const done = actions.delete("10");
    const again = await actions.delete("10");

    assertEquals([again, calls.length], [false, 1]);
    assertEquals(store.status("10")?.id, "10");

    calls[0]?.done.resolve(status());
    await done;
});

const changes: {
    name: "muteConversation" | "pin";
    flag: "muted" | "pinned";
    on: string;
    off: string;
}[] = [
    { name: "muteConversation", flag: "muted", on: "mute", off: "unmute" },
    { name: "pin", flag: "pinned", on: "pin", off: "unpin" },
];

for (const { name, flag, on, off } of changes) {
    Deno.test(`${name} stores the answer, and asks once while it runs`, async () => {
        const { store, calls, actions } = setup(status({ [flag]: false }));

        const done = actions[name]("10", true);
        const again = await actions[name]("10", true);
        const before = store.status("10")?.[flag];
        calls[0]?.done.resolve(status({ [flag]: true }));

        assertEquals([again, before, await done], [false, false, true]);
        assertEquals([calls.map(({ method }) => method), store.status("10")?.[flag]], [[on], true]);
    });

    Deno.test(`a refused ${name} rejects, keeps the status and can be tried again`, async () => {
        const { store, calls, actions } = setup(status({ [flag]: true }));

        const done = actions[name]("10", false);
        calls[0]?.done.reject(refusal(422));
        await assertRejects(() => done, ApiError);
        void actions[name]("10", false);

        assertEquals(calls.map(({ method }) => method), [off, off]);
        assertEquals(store.status("10")?.[flag], true);
    });

    Deno.test(`a ${name} reply keeps a like made while it ran`, async () => {
        const { store, calls, actions } = setup(status({ [flag]: false, favourited: false }));

        const done = actions[name]("10", true);
        void actions.set("10", "favourite", true);
        calls[1]?.done.resolve(status({ [flag]: false, favourited: true, favourites_count: 1 }));
        await Promise.resolve();
        // The reply was made before the like reached the server.
        calls[0]?.done.resolve(status({ [flag]: true, favourited: false }));
        await done;

        const { favourited, favourites_count } = store.status("10") ?? status();
        assertEquals([favourited, favourites_count, store.status("10")?.[flag]], [true, 1, true]);
    });
}

Deno.test("a pin answered after the status is gone doesn't bring it back", async () => {
    const { store, calls, actions } = setup();

    const done = actions.pin("10", true);
    store.removeStatus("10");
    calls[0]?.done.resolve(status({ pinned: true }));
    await done;

    assertEquals(store.status("10"), undefined);
});

Deno.test("a pin can run beside a mute of the conversation", () => {
    const { calls, actions } = setup();

    void actions.muteConversation("10", true);
    void actions.pin("10", true);

    assertEquals(calls.map(({ method }) => method), ["mute", "pin"]);
});
