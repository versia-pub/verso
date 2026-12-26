import { assertEquals, assertRejects } from "@std/assert";
import { flushSync } from "svelte";
import type { List } from "../../api/mod.ts";
import { importRunes } from "../../testing/runes.ts";
import { openLists, settle } from "../lists/testing.ts";

const { ListMembership } = await importRunes<typeof import("./list-membership.svelte.ts")>(
    import.meta.resolve("./list-membership.svelte.ts"),
);

const { observe } = await importRunes<typeof import("../../testing/root.svelte.ts")>(
    import.meta.resolve("../../testing/root.svelte.ts"),
);

const list = (id: string, title = `List ${id}`): List => ({
    id,
    title,
    replies_policy: "list",
    exclusive: false,
});

/** A membership of the account "2" whose calls stay open until the test settles them. */
const setup = () => {
    const { lists, calls, call, open } = openLists();
    const api = {
        accountLists: call("accountLists"),
        add: call("add"),
        remove: call("remove"),
    } as never as ConstructorParameters<typeof ListMembership>[0];
    const membership = new ListMembership(api, lists, "2");

    /** Loads with lists a and b, of which the account is in the ones named. */
    const loaded = async (...member: string[]) => {
        const loading = membership.load();
        open("lists").at(-1)?.done.resolve([list("a"), list("b")]);
        open("accountLists").at(-1)?.done.resolve(member.map((id) => list(id)));
        await loading;
    };

    return { membership, lists, calls, open, loaded };
};

Deno.test("it is loading until both calls answer, then holds the lists in order and the ones the account is in", async () => {
    const { membership, calls, open } = setup();

    assertEquals(membership.task.status, "idle");

    const loading = membership.load();

    assertEquals(membership.task.status, "loading");
    assertEquals(calls.map((c) => [c.method, c.args]), [["lists", []], ["accountLists", ["2"]]]);

    open("lists")[0].done.resolve([list("b"), list("a")]);
    assertEquals(membership.task.status, "loading");

    open("accountLists")[0].done.resolve([list("a")]);
    await loading;

    assertEquals(membership.task.status, "ready");
    assertEquals(membership.lists.map(({ id }) => id), ["b", "a"]);
    assertEquals([membership.has("a"), membership.has("b")], [true, false]);
});

Deno.test("a call that fails leaves the load failed, and loading again retries", async () => {
    const { membership, open } = setup();

    const first = membership.load();
    open("lists")[0].done.reject(new Error("down"));
    open("accountLists")[0].done.resolve([]);
    await first;

    assertEquals(membership.task.status, "failed");

    const retry = membership.load();

    assertEquals(membership.task.status, "loading");

    open("lists")[1].done.resolve([list("a")]);
    open("accountLists")[1].done.resolve([list("a")]);
    await retry;

    assertEquals(membership.task.status, "ready");
    assertEquals(membership.has("a"), true);
});

Deno.test("a load while one runs asks for nothing", async () => {
    const { membership, calls, open } = setup();

    const first = membership.load();
    const second = membership.load();

    assertEquals(calls.length, 2);

    open("lists")[0].done.resolve([]);
    open("accountLists")[0].done.resolve([]);
    await Promise.all([first, second]);
});

Deno.test("an account in no list is in none of them", async () => {
    const { membership, loaded } = setup();

    await loaded();

    assertEquals([membership.has("a"), membership.has("b"), membership.has("c")], [
        false,
        false,
        false,
    ]);
});

Deno.test("toggling adds the account at once and asks the server to", async () => {
    const { membership, open, loaded } = setup();
    await loaded();

    const done = membership.toggle("a");

    assertEquals(membership.has("a"), true);
    assertEquals(open("add").map((c) => c.args), [["a", "2"]]);

    open("add")[0].done.resolve(undefined);
    await done;

    assertEquals(membership.has("a"), true);
});

Deno.test("toggling a list the account is in removes it at once and asks the server to", async () => {
    const { membership, open, loaded } = setup();
    await loaded("a");

    const done = membership.toggle("a");

    assertEquals(membership.has("a"), false);
    assertEquals(open("remove").map((c) => c.args), [["a", "2"]]);

    open("remove")[0].done.resolve(undefined);
    await done;

    assertEquals(membership.has("a"), false);
});

Deno.test("a refused add puts the account back out of the list and rethrows", async () => {
    const { membership, open, loaded } = setup();
    await loaded();

    const done = membership.toggle("a");
    open("add")[0].done.reject(new Error("refused"));

    await assertRejects(() => done, Error, "refused");
    assertEquals(membership.has("a"), false);
});

Deno.test("a refused remove puts the account back in the list and rethrows", async () => {
    const { membership, open, loaded } = setup();
    await loaded("a");

    const done = membership.toggle("a");
    open("remove")[0].done.reject(new Error("refused"));

    await assertRejects(() => done, Error, "refused");
    assertEquals(membership.has("a"), true);
});

Deno.test("a toggle of a list whose call is pending is ignored, and works again once it settles", async () => {
    const { membership, calls, open, loaded } = setup();
    await loaded();

    const first = membership.toggle("a");
    const before = calls.length;
    await membership.toggle("a");

    assertEquals(calls.length, before);
    assertEquals(membership.has("a"), true);
    assertEquals([membership.pending("a"), membership.pending("b")], [true, false]);

    open("add")[0].done.resolve(undefined);
    await first;

    assertEquals(membership.pending("a"), false);

    const again = membership.toggle("a");

    assertEquals(open("remove").length, 1);

    open("remove")[0].done.resolve(undefined);
    await again;
});

Deno.test("toggles of different lists run independently", async () => {
    const { membership, open, loaded } = setup();
    await loaded();

    const a = membership.toggle("a");
    const b = membership.toggle("b");

    assertEquals(open("add").map((c) => c.args), [["a", "2"], ["b", "2"]]);

    open("add")[0].done.reject(new Error("refused"));
    open("add")[1].done.resolve(undefined);

    await assertRejects(() => a);
    await b;

    assertEquals([membership.has("a"), membership.has("b")], [false, true]);
});

Deno.test("a load that answers while a toggle is pending keeps the toggled membership", async () => {
    const { membership, open, loaded } = setup();
    await loaded("b");

    const toggled = membership.toggle("a");
    const reloading = membership.load();
    open("lists")[1].done.resolve([list("a"), list("b")]);
    open("accountLists")[1].done.resolve([list("b")]);
    await reloading;

    assertEquals([membership.has("a"), membership.has("b")], [true, true]);

    open("add")[0].done.resolve(undefined);
    await toggled;

    assertEquals(membership.has("a"), true);
});

Deno.test("a load that answers while a removal is pending keeps the account out of the list", async () => {
    const { membership, open, loaded } = setup();
    await loaded("a");

    const toggled = membership.toggle("a");
    const reloading = membership.load();
    open("lists")[1].done.resolve([list("a"), list("b")]);
    open("accountLists")[1].done.resolve([list("a")]);
    await reloading;

    assertEquals(membership.has("a"), false);

    open("remove")[0].done.resolve(undefined);
    await toggled;

    assertEquals(membership.has("a"), false);
});

Deno.test("a toggle that finishes while a load runs outlasts the older answer", async () => {
    const { membership, open, loaded } = setup();
    await loaded();
    const loading = membership.load();
    open("accountLists").at(-1)?.done.resolve([]);

    const toggling = membership.toggle("a");
    open("add")[0].done.resolve(undefined);
    await toggling;
    open("lists").at(-1)?.done.resolve([list("a"), list("b")]);
    await loading;

    assertEquals(membership.has("a"), true);
});

Deno.test("a reload keeps the loaded lists shown until it answers, then shows the answer", async () => {
    const { membership, open, loaded } = setup();
    await loaded("a");

    const loading = membership.load();

    assertEquals([membership.task.status, membership.has("a")], ["ready", true]);

    open("lists").at(-1)?.done.resolve([list("a"), list("b")]);
    open("accountLists").at(-1)?.done.resolve([list("b")]);
    await loading;

    assertEquals([membership.task.status, membership.has("a"), membership.has("b")], [
        "ready",
        false,
        true,
    ]);
});

Deno.test("an effect reading a list's membership reruns when it is toggled", async () => {
    const { membership, open, loaded } = setup();
    await loaded();
    const { seen, stop } = observe(() => membership.has("a"));
    flushSync();

    const toggling = membership.toggle("a");
    flushSync();
    open("add")[0].done.resolve(undefined);
    await toggling;
    stop();

    assertEquals(seen, [false, true]);
});

Deno.test("the panel's lists follow the ones made and deleted elsewhere", async () => {
    const { membership, lists, open, loaded } = setup();
    await loaded("a");

    const made = lists.create({ title: "New" });
    open("create")[0].done.resolve(list("c"));
    await made;
    const removed = lists.remove("a");
    await settle();
    open("delete")[0].done.resolve(undefined);
    await removed;

    assertEquals(membership.lists.map(({ id }) => id), ["b", "c"]);
});

Deno.test("shows no lists until it knows which ones hold the account", async () => {
    const { membership, lists, open } = setup();
    const listing = lists.task.run();
    open("lists")[0].done.resolve([list("a")]);
    await listing;

    const loading = membership.load();

    assertEquals(membership.lists, []);
    open("lists")[1].done.resolve([list("a")]);
    open("accountLists")[0].done.resolve([]);
    await loading;
    assertEquals(membership.lists.length, 1);
});
