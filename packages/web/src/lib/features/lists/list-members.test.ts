import { assertEquals, assertRejects } from "@std/assert";
import type { Account } from "../../api/mod.ts";
import { answeringMembers as answering, openLists, people, person, settle } from "./testing.ts";

const ids = (accounts: readonly Account[] | undefined) => accounts?.map(({ id }) => id);

Deno.test("knows no members until they load, then has them in the server's order", async () => {
    const { lists, asked } = answering([person("2"), person("1")]);
    const members = lists.members("7");
    assertEquals(members.accounts, undefined);

    await members.task.run();

    assertEquals([ids(members.accounts), members.more], [["2", "1"], false]);
    assertEquals(asked, [["7", { limit: 41 }]]);
    assertEquals(lists.members("7"), members);
});

Deno.test("tells a list of 40 from one with more than that", async () => {
    const { lists } = answering([], people(40), people(41));
    const counts: unknown[] = [];

    for (const id of ["none", "forty", "more"]) {
        const members = lists.members(id);
        await members.task.run();
        counts.push([members.accounts?.length, members.more]);
    }

    assertEquals(counts, [[0, false], [40, false], [40, true]]);
});

Deno.test("shows a member as the store has them now", async () => {
    const { lists, store } = answering([person("1")]);
    await lists.members("7").task.run();

    store.store.addAccount({ ...person("1"), display_name: "Renamed" });

    assertEquals(lists.members("7").accounts?.[0]?.display_name, "Renamed");
});

Deno.test("keeps the members when loading again fails, and tries again the next time", async () => {
    const { lists } = answering([person("1")], new Error("gone"), [person("2")]);
    const members = lists.members("7");
    await members.task.run();

    await members.task.run();
    assertEquals([members.task.status, ids(members.accounts)], ["failed", ["1"]]);

    await members.task.run();
    assertEquals([members.task.status, ids(members.accounts)], ["ready", ["2"]]);
});

/** The members of a list, loaded with `accounts`, and their requests left open. */
const loadedMembers = async (accounts: readonly Account[]) => {
    const held = openLists();
    const members = held.lists.members("7");
    const loading = members.task.run();
    held.open("accounts")[0].done.resolve({ items: accounts });
    await loading;

    return { ...held, members };
};

Deno.test("asks for every member at once, however many there are", async () => {
    const { members, open } = await loadedMembers(people(41));

    const loading = members.all.run();
    open("accounts")[1].done.resolve({ items: people(90) });
    await loading;

    assertEquals(open("accounts")[1].args[1], { limit: 0 });
    assertEquals([members.accounts?.length, members.complete, members.more], [90, true, false]);
});

Deno.test("a first page that answers late doesn't replace every member", async () => {
    const { lists, open } = openLists();
    const members = lists.members("7");

    const first = members.task.run();
    const all = members.all.run();
    open("accounts")[1].done.resolve({ items: people(90) });
    await all;
    open("accounts")[0].done.resolve({ items: people(41) });
    await first;

    assertEquals([members.accounts?.length, members.complete], [90, true]);
});

Deno.test("a double press adds a member once, shown first at once", async () => {
    const { members, open } = await loadedMembers([person("1")]);

    const added = members.add(person("2"));
    await members.add(person("2"));
    await members.remove("2");

    assertEquals(ids(members.accounts), ["2", "1"]);
    assertEquals([members.has("2"), members.pending("2")], [true, true]);
    assertEquals([open("addAccounts").length, open("removeAccounts").length], [1, 0]);
    open("addAccounts")[0].done.resolve(undefined);
    await added;
    assertEquals(members.pending("2"), false);
});

Deno.test("a refused add takes the member out again", async () => {
    const { members, open } = await loadedMembers([person("1")]);

    const added = members.add(person("2"));
    open("addAccounts")[0].done.reject(new Error("refused"));

    await assertRejects(() => added, Error, "refused");
    assertEquals(ids(members.accounts), ["1"]);
});

Deno.test("refused removals put the members back in their places", async () => {
    const { members, open } = await loadedMembers([person("1"), person("2"), person("3")]);

    const last = members.remove("3");
    const middle = members.remove("2");
    assertEquals(ids(members.accounts), ["1"]);
    open("removeAccounts")[0].done.reject(new Error("refused"));
    await assertRejects(() => last);
    open("removeAccounts")[1].done.reject(new Error("refused"));
    await assertRejects(() => middle);

    assertEquals(ids(members.accounts), ["1", "2", "3"]);
});

Deno.test("a load asked before a removal doesn't bring the member back", async () => {
    const { members, open } = await loadedMembers([person("1"), person("2")]);
    const loading = members.task.run();

    const removed = members.remove("2");
    open("removeAccounts")[0].done.resolve(undefined);
    await removed;
    open("accounts")[1].done.resolve({ items: [person("1"), person("2")] });
    await settle();

    assertEquals(ids(members.accounts), ["1"]);
    open("accounts")[2].done.resolve({ items: [person("1")] });
    await loading;
    assertEquals(ids(members.accounts), ["1"]);
});
